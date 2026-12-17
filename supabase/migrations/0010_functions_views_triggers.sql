-- 0010_functions_views_triggers.sql (CLAUDE_BUILD_SPEC.md section 6.9)

-- updated_at trigger ----------------------------------------------------------
create or replace function public.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

do $$
declare r record;
begin
  for r in
    select c.table_name from information_schema.columns c
    join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name
    where c.table_schema = 'public' and c.column_name = 'updated_at' and t.table_type = 'BASE TABLE'
  loop
    execute format('create trigger set_updated_at before update on public.%I for each row execute function public.set_updated_at()', r.table_name);
  end loop;
end $$;

-- New auth user -> profile ----------------------------------------------------
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, avatar_url)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name'), new.raw_user_meta_data->>'avatar_url')
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Workspace-local "today" -------------------------------------------------------
create or replace function public.workspace_today(p_workspace_id uuid) returns date
language sql stable security definer set search_path = public as $$
  select (now() at time zone coalesce((select timezone from workspaces where id = p_workspace_id), 'UTC'))::date;
$$;

-- provision_workspace ----------------------------------------------------------
-- Preset data lives in code (src/config/*). The server builds a catalog JSON with
-- buildProvisioningCatalog() and passes it here, so presets stay editable in TS
-- while the inserts run in one transaction.
-- p_catalog: { divisions, terminology, qualification_questions,
--              stages: [{key,label,is_won,is_lost}],
--              agents: [{key,name,description,instructions,tone,model_tier,color,icon,handoff_condition,position}],
--              rules: [{key,label,description,enabled,config,position}],
--              automations: [{key,name,description,category,agent_key,icon,color,enabled,minutes_saved_per_run,position}] }
create or replace function public.provision_workspace(p_workspace_id uuid, p_catalog jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_pos int := 0;
  r jsonb;
begin
  -- Allowed: platform admin, workspace owner/admin, or a server context with no end-user JWT
  -- (service role / direct DB connection). Anonymous callers are rejected.
  if not (is_platform_admin()
          or has_workspace_role(p_workspace_id, array['owner','admin']::member_role[])
          or (auth.uid() is null and coalesce(auth.role(), 'service_role') = 'service_role')) then
    raise exception 'not allowed to provision workspace %', p_workspace_id;
  end if;

  update workspaces set
    divisions = coalesce(p_catalog->'divisions', divisions),
    terminology = coalesce(p_catalog->'terminology', terminology),
    qualification_questions = coalesce(p_catalog->'qualification_questions', qualification_questions)
  where id = p_workspace_id;

  for r in select * from jsonb_array_elements(coalesce(p_catalog->'stages', '[]'::jsonb)) loop
    insert into pipeline_stages (workspace_id, key, label, position, is_won, is_lost)
    values (p_workspace_id, r->>'key', r->>'label', v_pos, coalesce((r->>'is_won')::boolean, false), coalesce((r->>'is_lost')::boolean, false))
    on conflict (workspace_id, key) do update set label = excluded.label, position = excluded.position;
    v_pos := v_pos + 1;
  end loop;

  for r in select * from jsonb_array_elements(coalesce(p_catalog->'agents', '[]'::jsonb)) loop
    insert into agents (workspace_id, key, name, description, instructions, tone, model_tier, color, icon, handoff_condition, position, enabled)
    values (p_workspace_id, (r->>'key')::agent_key, r->>'name', r->>'description', r->>'instructions',
            coalesce(r->>'tone', 'friendly_local'), coalesce(r->>'model_tier', 'fast')::model_tier,
            r->>'color', r->>'icon', r->>'handoff_condition', coalesce((r->>'position')::int, 0),
            coalesce((r->>'enabled')::boolean, true))
    on conflict (workspace_id, key, name) do nothing;
  end loop;

  for r in select * from jsonb_array_elements(coalesce(p_catalog->'rules', '[]'::jsonb)) loop
    insert into supervisor_rules (workspace_id, key, label, description, enabled, config, position)
    values (p_workspace_id, r->>'key', r->>'label', r->>'description', coalesce((r->>'enabled')::boolean, true),
            coalesce(r->'config', '{}'::jsonb), coalesce((r->>'position')::int, 0))
    on conflict (workspace_id, key) do nothing;
  end loop;

  for r in select * from jsonb_array_elements(coalesce(p_catalog->'automations', '[]'::jsonb)) loop
    insert into automations (workspace_id, key, name, description, category, agent_id, icon, color, enabled, minutes_saved_per_run, position)
    values (p_workspace_id, r->>'key', r->>'name', r->>'description', (r->>'category')::automation_category,
            (select a.id from agents a where a.workspace_id = p_workspace_id and a.key = (r->>'agent_key')::agent_key order by a.position limit 1),
            r->>'icon', r->>'color', coalesce((r->>'enabled')::boolean, false),
            coalesce((r->>'minutes_saved_per_run')::numeric, 5), coalesce((r->>'position')::int, 0))
    on conflict (workspace_id, key) do nothing;
  end loop;
end $$;

revoke all on function public.provision_workspace(uuid, jsonb) from public, anon;

-- Dashboard views (security_invoker so RLS applies) ----------------------------
create or replace view public.v_revenue_won_monthly with (security_invoker = true) as
  select workspace_id,
         division_key,
         date_trunc('month', won_on)::date as month,
         sum(value_cents)::bigint as value_cents,
         count(*)::int as wins_count
  from wins
  group by workspace_id, division_key, date_trunc('month', won_on);

create or replace view public.v_value_by_division with (security_invoker = true) as
  select w.workspace_id,
         w.division_key,
         sum(w.value_cents)::bigint as value_cents,
         count(*)::int as wins_count
  from wins w
  where w.won_on > (public.workspace_today(w.workspace_id) - interval '12 months')
  group by w.workspace_id, w.division_key;

-- KPI function so the Overview can filter by division (?division=)
create or replace function public.get_overview_kpis(p_workspace_id uuid, p_division text default null)
returns jsonb language sql stable security invoker set search_path = public as $$
  with ws as (select id, public.workspace_today(id) as today, timezone from workspaces where id = p_workspace_id),
  b as (
    select today,
           date_trunc('month', today)::date as month_start,
           (date_trunc('month', today) - interval '1 month')::date as prev_month_start,
           (today - interval '1 month')::date as prev_same_day
    from ws
  )
  select jsonb_build_object(
    'live_jobs', (select count(*) from jobs j where j.workspace_id = p_workspace_id and j.status = 'in_progress'
                    and (p_division is null or j.division_key = p_division)),
    'crews_on_site', (select count(distinct coalesce(f.crew_name, f.id::text)) from job_assignments a
                        join field_team_members f on f.id = a.field_member_id
                        join jobs j on j.id = a.job_id
                        where a.workspace_id = p_workspace_id and a.work_date = (select today from b)
                          and (p_division is null or j.division_key = p_division)),
    'new_leads_7d', (select count(*) from enquiries e where e.workspace_id = p_workspace_id
                       and e.created_at >= now() - interval '7 days' and (p_division is null or e.division_key = p_division)),
    'new_leads_prev_7d', (select count(*) from enquiries e where e.workspace_id = p_workspace_id
                       and e.created_at >= now() - interval '14 days' and e.created_at < now() - interval '7 days'
                       and (p_division is null or e.division_key = p_division)),
    'open_pipeline_count', (select count(*) from enquiries e left join pipeline_stages s on s.id = e.stage_id
                       where e.workspace_id = p_workspace_id and coalesce(s.is_won, false) = false and coalesce(s.is_lost, false) = false
                         and e.won_at is null and e.lost_at is null and (p_division is null or e.division_key = p_division)),
    'open_pipeline_cents', (select coalesce(sum(e.estimated_value_cents), 0) from enquiries e left join pipeline_stages s on s.id = e.stage_id
                       where e.workspace_id = p_workspace_id and coalesce(s.is_won, false) = false and coalesce(s.is_lost, false) = false
                         and e.won_at is null and e.lost_at is null and (p_division is null or e.division_key = p_division)),
    'won_this_month_cents', (select coalesce(sum(value_cents), 0) from wins w where w.workspace_id = p_workspace_id
                       and w.won_on >= (select month_start from b) and w.won_on <= (select today from b)
                       and (p_division is null or w.division_key = p_division)),
    'won_same_time_last_month_cents', (select coalesce(sum(value_cents), 0) from wins w where w.workspace_id = p_workspace_id
                       and w.won_on >= (select prev_month_start from b) and w.won_on <= (select prev_same_day from b)
                       and (p_division is null or w.division_key = p_division)),
    'missed_calls_saved', (select count(*) from call_logs c where c.workspace_id = p_workspace_id and c.missed
                       and c.text_back_sent_at is not null and c.created_at >= now() - interval '30 days'),
    'avg_first_reply_seconds', (select round(avg(e.first_response_seconds))::int from enquiries e
                       where e.workspace_id = p_workspace_id and e.first_response_seconds is not null
                         and e.created_at >= now() - interval '30 days' and (p_division is null or e.division_key = p_division)),
    'automations_on', (select count(*) from automations a where a.workspace_id = p_workspace_id and a.enabled),
    'automations_total', (select count(*) from automations a where a.workspace_id = p_workspace_id),
    'runs_this_month', (select count(*) from workflow_runs r where r.workspace_id = p_workspace_id and not r.is_dry_run
                       and r.started_at >= date_trunc('month', now()))
  );
$$;

create or replace view public.v_overview_kpis with (security_invoker = true) as
  select w.id as workspace_id, public.get_overview_kpis(w.id, null) as kpis from workspaces w;

create or replace view public.v_automation_stats_month with (security_invoker = true) as
  select a.workspace_id,
         count(r.id)::int as runs,
         coalesce(sum(a.minutes_saved_per_run) filter (where r.status = 'succeeded'), 0) / 60.0 as hours_saved,
         coalesce(sum(r.pipeline_value_cents), 0)::bigint as pipeline_touched_cents,
         case when count(r.id) = 0 then null
              else round(100.0 * count(*) filter (where r.status = 'succeeded') / count(r.id), 1) end as success_rate_pct,
         count(*) filter (where r.needed_human)::int as needed_human
  from automations a
  left join workflow_runs r on r.automation_id = a.id and not r.is_dry_run and r.started_at >= date_trunc('month', now())
  group by a.workspace_id;

create or replace view public.v_supervisor_metrics with (security_invoker = true) as
  select w.id as workspace_id,
         (select count(*) from agents g where g.workspace_id = w.id and g.status = 'working' and g.key <> 'supervisor')::int as agents_working,
         (select count(*) from agents g where g.workspace_id = w.id and g.key <> 'supervisor')::int as agents_total,
         (select count(*) from workflow_runs r where r.workspace_id = w.id and r.status in ('running','waiting','queued','needs_approval'))::int as tasks_in_flight,
         (select count(*) from supervisor_decisions d where d.workspace_id = w.id and d.kind = 'handed_off' and d.created_at >= current_date)::int as handoffs_today,
         (select count(*) from approvals p where p.workspace_id = w.id and p.status = 'pending')::int as needs_ok,
         (select count(*) from supervisor_decisions d where d.workspace_id = w.id and d.kind = 'fixed' and d.created_at >= date_trunc('month', now()))::int as fixed_by_itself,
         (select case when count(*) = 0 then null else round(100.0 * count(*) filter (where r.status = 'succeeded') / count(*), 1) end
            from workflow_runs r where r.workspace_id = w.id and r.started_at >= date_trunc('month', now()) and not r.is_dry_run) as done_on_time_pct
  from workspaces w;

create or replace view public.v_seat_usage with (security_invoker = true) as
  select w.id as workspace_id, w.plan_name, w.seat_limit,
         (select count(*) from workspace_members m where m.workspace_id = w.id)::int as seats_used
  from workspaces w;

-- Sidebar badge counts in one round trip
create or replace function public.get_sidebar_counts(p_workspace_id uuid)
returns jsonb language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'tasks_open', (select count(*) from tasks where workspace_id = p_workspace_id and status in ('open','in_progress')),
    'crews_active', (select count(distinct coalesce(crew_name, id::text)) from field_team_members where workspace_id = p_workspace_id and active),
    'clients', (select count(*) from contacts where workspace_id = p_workspace_id and type in ('client','past_client')),
    'enquiries_unread', (select count(*) from threads where workspace_id = p_workspace_id and unread_count > 0),
    'quotes_in_review', (select count(*) from quotes where workspace_id = p_workspace_id and status = 'in_review'),
    'invoices_overdue', (select count(*) from invoices where workspace_id = p_workspace_id
                          and (status = 'overdue' or (status in ('sent','partially_paid') and due_on < public.workspace_today(p_workspace_id)))),
    'invoices_unpaid', (select count(*) from invoices where workspace_id = p_workspace_id and status in ('sent','partially_paid','overdue')),
    'approvals_pending', (select count(*) from approvals where workspace_id = p_workspace_id and status = 'pending'),
    'tasks_overdue', (select count(*) from tasks where workspace_id = p_workspace_id and status in ('open','in_progress') and due_at < now()),
    'notifications_unread', (select count(*) from notifications where workspace_id = p_workspace_id and read_at is null
                              and (user_id is null or user_id = auth.uid()))
  );
$$;

-- Agent references that the spec left without FKs (agents is created after these tables).
alter table public.tasks add constraint tasks_agent_fk foreign key (created_by_agent_id) references public.agents(id) on delete set null;
alter table public.appointments add constraint appointments_agent_fk foreign key (booked_by_agent_id) references public.agents(id) on delete set null;
alter table public.supplier_quotes add constraint supplier_quotes_agent_fk foreign key (parsed_by_agent_id) references public.agents(id) on delete set null;
