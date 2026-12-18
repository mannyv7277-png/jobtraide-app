-- 0015_advisor_hardening.sql — fixes from the Supabase security/performance advisors on the hosted project.

-- Trigger functions get a fixed search_path.
alter function public.set_updated_at() set search_path = public;
alter function public.ensure_website_lead_key() set search_path = public;

-- handle_new_user only runs as the auth.users trigger; nobody should call it over the API.
revoke all on function public.handle_new_user() from public, anon, authenticated;

-- Profiles policies: evaluate auth.uid() once per query, not per row.
alter policy "read own profile" on public.profiles
  using (id = (select auth.uid()) or (select public.is_platform_admin()));
alter policy "update own profile" on public.profiles
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()) and is_platform_admin = (select public.is_platform_admin())); -- cannot self-promote
