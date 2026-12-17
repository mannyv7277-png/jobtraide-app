-- 0011_realtime.sql — realtime publication + storage buckets
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table
      public.messages, public.threads, public.approvals, public.agents, public.supervisor_decisions,
      public.activity_logs, public.workflow_runs, public.notifications, public.wins;
  end if;
end $$;

-- Storage buckets (section 7.4). Skipped on plain Postgres (local tests) where the storage schema is absent.
do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    insert into storage.buckets (id, name, public) values
      ('branding', 'branding', true),
      ('job-photos', 'job-photos', false),
      ('documents', 'documents', false),
      ('attachments', 'attachments', false)
    on conflict (id) do nothing;

    execute $p$create policy "branding admin write" on storage.objects for insert to authenticated
      with check (bucket_id = 'branding' and public.has_workspace_role(((storage.foldername(name))[1])::uuid, array['owner','admin']::public.member_role[]))$p$;
    execute $p$create policy "branding admin update" on storage.objects for update to authenticated
      using (bucket_id = 'branding' and public.has_workspace_role(((storage.foldername(name))[1])::uuid, array['owner','admin']::public.member_role[]))$p$;
    execute $p$create policy "tenant files read" on storage.objects for select to authenticated
      using (bucket_id in ('job-photos','documents','attachments') and public.is_workspace_member(((storage.foldername(name))[1])::uuid))$p$;
    execute $p$create policy "tenant files write" on storage.objects for insert to authenticated
      with check (bucket_id in ('job-photos','documents','attachments') and public.is_workspace_member(((storage.foldername(name))[1])::uuid))$p$;
  end if;
end $$;
