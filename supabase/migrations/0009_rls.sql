-- 0009_rls.sql — Row-level security (CLAUDE_BUILD_SPEC.md section 7)

-- 7.1 Helper functions -------------------------------------------------------
create or replace function public.is_platform_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_platform_admin from profiles where id = auth.uid()), false);
$$;

create or replace function public.is_workspace_member(p_workspace_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from workspace_members m
    where m.workspace_id = p_workspace_id and m.user_id = auth.uid()
  ) or is_platform_admin();
$$;

create or replace function public.has_workspace_role(p_workspace_id uuid, p_roles member_role[]) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from workspace_members m
    where m.workspace_id = p_workspace_id and m.user_id = auth.uid() and m.role = any(p_roles)
  ) or is_platform_admin();
$$;

-- Do two users share at least one workspace? (profile visibility for avatars/assignees)
create or replace function public.shares_workspace_with(p_user_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from workspace_members a
    join workspace_members b on a.workspace_id = b.workspace_id
    where a.user_id = auth.uid() and b.user_id = p_user_id
  );
$$;

-- 7.2 Standard tenant policy pattern ----------------------------------------
-- read/insert/update: any member (insert/update narrowed for some tables below)
-- delete: owner/admin
do $$
declare
  t text;
  write_roles text;
  tenant_tables text[] := array[
    'contacts','enquiries','pipeline_stages','jobs','job_assignments','job_updates','appointments',
    'tasks','announcements','quotes','invoices','payments','wins','subcontractors','suppliers',
    'supplier_quotes','threads','messages','call_logs','agents','supervisor_rules','approvals',
    'supervisor_decisions','agent_memory','workflows','automations','workflow_runs','workflow_run_steps',
    'activity_logs','notifications','field_team_members','integration_connections','weather_snapshots',
    'ai_usage','workspace_invites'
  ];
begin
  foreach t in array tenant_tables loop
    execute format('alter table public.%I enable row level security', t);

    -- Role refinements (section 7.2)
    if t in ('quotes','invoices','payments','wins') then
      write_roles := 'array[''owner'',''admin'',''office'']::member_role[]';
    elsif t in ('agents','supervisor_rules','workflows','automations','approvals','integration_connections','workspace_invites') then
      write_roles := 'array[''owner'',''admin'']::member_role[]';
    else
      write_roles := null;
    end if;

    execute format('create policy "members read %1$s" on public.%1$I for select using (is_workspace_member(workspace_id))', t);

    if write_roles is null then
      execute format('create policy "members insert %1$s" on public.%1$I for insert with check (is_workspace_member(workspace_id))', t);
      execute format('create policy "members update %1$s" on public.%1$I for update using (is_workspace_member(workspace_id)) with check (is_workspace_member(workspace_id))', t);
    else
      execute format('create policy "role insert %1$s" on public.%1$I for insert with check (has_workspace_role(workspace_id, %2$s))', t, write_roles);
      execute format('create policy "role update %1$s" on public.%1$I for update using (has_workspace_role(workspace_id, %2$s)) with check (has_workspace_role(workspace_id, %2$s))', t, write_roles);
    end if;

    execute format('create policy "admins delete %1$s" on public.%1$I for delete using (has_workspace_role(workspace_id, array[''owner'',''admin'']::member_role[]))', t);
  end loop;
end $$;

-- Invites contain tokens: only owner/admin may read them (override the generic member read)
drop policy "members read workspace_invites" on public.workspace_invites;
create policy "admins read workspace_invites" on public.workspace_invites
  for select using (has_workspace_role(workspace_id, array['owner','admin']::member_role[]));

-- 7.3 Workspaces, members, profiles ------------------------------------------
alter table public.workspaces enable row level security;
create policy "members read own workspaces" on public.workspaces for select using (is_workspace_member(id));
create policy "owners update workspace" on public.workspaces for update
  using (has_workspace_role(id, array['owner','admin']::member_role[]))
  with check (has_workspace_role(id, array['owner','admin']::member_role[]));
create policy "platform admin manages workspaces" on public.workspaces for all
  using (is_platform_admin()) with check (is_platform_admin());

alter table public.workspace_members enable row level security;
create policy "members read membership" on public.workspace_members for select using (is_workspace_member(workspace_id));
create policy "admins manage membership" on public.workspace_members for all
  using (has_workspace_role(workspace_id, array['owner','admin']::member_role[]))
  with check (has_workspace_role(workspace_id, array['owner','admin']::member_role[]));

alter table public.profiles enable row level security;
create policy "read own profile" on public.profiles for select using (id = auth.uid() or is_platform_admin());
create policy "read teammates profiles" on public.profiles for select using (shares_workspace_with(id));
create policy "update own profile" on public.profiles for update using (id = auth.uid())
  with check (id = auth.uid() and is_platform_admin = public.is_platform_admin()); -- cannot self-promote

-- 7.4 Service-role-only tables ----------------------------------------------
alter table public.webhook_events enable row level security; -- no policies on purpose
