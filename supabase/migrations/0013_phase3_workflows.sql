-- 0013_phase3_workflows.sql — Phase 3: workflow executor state, reviews, provisioning of the
-- 18 automation workflows (CLAUDE_BUILD_SPEC.md sections 11, 14, 17).

-- Workflow runs are resumable: the executor stores where it stopped (waits, approvals).
alter table workflow_runs
  add column if not exists cursor text[] not null default '{}',          -- node ids still to run
  add column if not exists resume_at timestamptz,                         -- wait node: when to continue
  add column if not exists waiting_approval_id uuid references approvals(id) on delete set null,
  add column if not exists dedupe_key text;                               -- one live run per subject (e.g. quote:<id>)

create unique index if not exists workflow_runs_dedupe
  on workflow_runs (workflow_id, dedupe_key) where dedupe_key is not null and not is_dry_run;
create index if not exists workflow_runs_waiting on workflow_runs (resume_at) where status = 'waiting';
create index if not exists workflow_runs_approval on workflow_runs (waiting_approval_id) where waiting_approval_id is not null;
create index if not exists workflows_trigger on workflows (workspace_id, trigger_type) where status = 'active';

-- Reviews (automation 17/18): requests sent and reviews imported for reply drafts.
create table if not exists reviews (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  contact_id uuid references contacts(id) on delete set null,
  job_id uuid references jobs(id) on delete set null,
  source text not null default 'google',
  author_name text,
  rating int check (rating between 1 and 5),
  body text,
  reply_draft text,
  replied_at timestamptz,
  external_id text,
  created_at timestamptz not null default now(),
  unique (workspace_id, source, external_id)
);
create index if not exists reviews_ws on reviews (workspace_id, created_at desc);

alter table reviews enable row level security;
drop policy if exists "members read reviews" on reviews;
drop policy if exists "members insert reviews" on reviews;
drop policy if exists "members update reviews" on reviews;
drop policy if exists "admins delete reviews" on reviews;
create policy "members read reviews" on reviews for select using (is_workspace_member(workspace_id));
create policy "members insert reviews" on reviews for insert with check (is_workspace_member(workspace_id));
create policy "members update reviews" on reviews for update using (is_workspace_member(workspace_id)) with check (is_workspace_member(workspace_id));
create policy "admins delete reviews" on reviews for delete using (has_workspace_role(workspace_id, array['owner','admin']::member_role[]));

-- Jobs: when the daily client update last went out (automation 11).
alter table jobs add column if not exists last_client_update_at timestamptz;
-- Invoices: payment-received receipt sent (automation 16).
alter table invoices add column if not exists receipt_sent_at timestamptz;

-- provision_workspace: automations may carry their workflow template
--   automations[].workflow = { name, description, trigger_type, trigger_config, graph }
-- The workflow is created active (published) and linked; the automation's enabled flag gates runs.
create or replace function public.provision_workspace(p_workspace_id uuid, p_catalog jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_pos int := 0;
  r jsonb;
  v_agent uuid;
  v_wf uuid;
begin
  if not (is_platform_admin()
          or has_workspace_role(p_workspace_id, array['owner','admin']::member_role[])
          or (auth.uid() is null and coalesce(auth.role(), 'service_role') = 'service_role')) then
    raise exception 'not allowed to provision workspace %', p_workspace_id;
  end if;

  update workspaces set
    divisions = coalesce(p_catalog->'divisions', divisions),
    terminology = coalesce(p_catalog->'terminology', terminology),
    qualification_questions = coalesce(p_catalog->'qualification_questions', qualification_questions),
    weather = case when p_catalog ? 'weather' then coalesce(weather, '{}'::jsonb) || (p_catalog->'weather') else weather end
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
    v_agent := (select a.id from agents a where a.workspace_id = p_workspace_id and a.key = (r->>'agent_key')::agent_key order by a.position limit 1);
    insert into automations (workspace_id, key, name, description, category, agent_id, icon, color, enabled, minutes_saved_per_run, position)
    values (p_workspace_id, r->>'key', r->>'name', r->>'description', (r->>'category')::automation_category,
            v_agent, r->>'icon', r->>'color', coalesce((r->>'enabled')::boolean, false),
            coalesce((r->>'minutes_saved_per_run')::numeric, 5), coalesce((r->>'position')::int, 0))
    on conflict (workspace_id, key) do nothing;

    if r ? 'workflow' and not exists (
      select 1 from automations a where a.workspace_id = p_workspace_id and a.key = r->>'key' and a.workflow_id is not null
    ) then
      insert into workflows (workspace_id, name, description, owner_agent_id, status, trigger_type, trigger_config, graph_json, published_graph_json)
      values (p_workspace_id, r->'workflow'->>'name', r->'workflow'->>'description', v_agent, 'active',
              r->'workflow'->>'trigger_type', coalesce(r->'workflow'->'trigger_config', '{}'::jsonb),
              r->'workflow'->'graph', r->'workflow'->'graph')
      returning id into v_wf;
      update automations set workflow_id = v_wf where workspace_id = p_workspace_id and key = r->>'key';
    end if;
  end loop;
end $$;

revoke all on function public.provision_workspace(uuid, jsonb) from public, anon;
