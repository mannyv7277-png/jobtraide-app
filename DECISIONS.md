# Decisions

Choices and assumptions made where the spec was silent or the environment forced a deviation.

## Phase 1

| # | Decision | Why |
|---|---|---|
| 1 | **No hosted Supabase project yet.** Built and verified against the Supabase CLI local stack (`pnpm db:start`) and plain Postgres 16. | The chosen org is at the free-plan project limit. The owner chose "build locally for now". Migrations apply unchanged to a hosted project later (`supabase link` + `supabase db push`). |
| 2 | Next.js **15.5**, React 19, **Tailwind v4** (CSS `@theme`, no `tailwind.config.ts`), Zod **v4**, Recharts **3**, lucide-react **1.x**. | Current versions from `create-next-app@15`. Tailwind v4 maps the brand CSS variables via `@theme inline` in `globals.css` (spec 8.1 allows either). |
| 3 | **shadcn CLI not used.** A few equivalent primitives (Button, Card, Badge, Input, Dialog/Sheet, DropdownMenu) are hand-written in `src/components/ui` on top of the `radix-ui` package. | The shadcn registry host isn't reachable from the build environment. Same API style, so shadcn components can be added later. |
| 4 | **Inter via `next/font/google`.** | Spec branding default font. |
| 5 | `provision_workspace(p_workspace_id uuid, p_catalog jsonb)` takes the preset catalog as JSON, built in TS by `buildProvisioningCatalog()`. | Spec 6.9 allows "preset data passed as JSON". Presets stay editable in `src/config/*`; inserts run atomically in SQL. Callable by platform admin, workspace owner/admin, or service role. Anonymous callers are rejected and `execute` is revoked from `anon`. |
| 6 | Workflows for the 18 automations are **not** generated at provisioning in Phase 1. Automation rows are created (with agent + enabled flag); only the seed creates the "New lead → qualify → book survey" workflow. | Workflow templates and the executor land in Phase 3. |
| 7 | Added `get_overview_kpis(workspace_id, division)` and `get_sidebar_counts(workspace_id)` (both `security invoker`), plus `workspace_today()`. `v_overview_kpis` is a thin view over the function. | The Overview division filter needs a parameter; a plain view can't take one. One RPC for badge counts keeps the shell to a single round trip. |
| 8 | "Live jobs" = jobs with status `in_progress`. "Crews on site" = distinct `crew_name` with a `job_assignments` row for workspace-local today. "Missed calls saved" = last 30 days. "Avg first reply" = enquiries in the last 30 days. | Spec gives the labels, not exact windows. |
| 9 | Added FKs `tasks.created_by_agent_id`, `appointments.booked_by_agent_id`, `supplier_quotes.parsed_by_agent_id` → `agents(id)` (in 0010). | The spec left them without FKs because `agents` is created later; needed for PostgREST joins and integrity. |
| 10 | RLS: the standard 4-policy pattern is applied in a loop over all tenant tables. `workspace_invites` is owner/admin-only (also for reads, because of tokens). Profiles get an extra "teammates" read policy via `shares_workspace_with()`. Users cannot set `is_platform_admin` on themselves. | Spec 7.2–7.3. |
| 11 | Storage buckets and the realtime publication are created inside guarded `DO` blocks in `0011_realtime.sql`. | Lets the same migrations run on plain Postgres (CI / RLS test) where `storage` and `supabase_realtime` don't exist. |
| 12 | `supabase/local/auth_stub.sql` + `scripts/db-reset-local.sh` create a minimal `auth` schema and roles on plain Postgres. | CI can run migrations + the RLS isolation test without Docker. Not used on real Supabase. |
| 13 | `scripts/check-rls.ts` runs inside a transaction that is rolled back; it copies one of B's rows and tries to insert it as A, and treats *any* error other than a permission error on update/delete as a leak. Also exported for `tests/rls/isolation.test.ts`. | Safe to run against any database; catches policies that only partly leak. |
| 14 | Seed users are created through the Supabase Auth admin API when `SUPABASE_SERVICE_ROLE_KEY` is set, or inserted into `auth.users` otherwise. Demo password defaults to the value in `scripts/seed.ts` (override with `SEED_PASSWORD`). | Works against the local stack, a hosted project, or plain Postgres. |
| 15 | Invites: Phase 1 shows a copyable invite link (`/invite/<token>`) instead of emailing it. Accepting creates the auth user with the service role (the token is the authorization) and enforces the seat limit. | Email channel arrives in Phase 2 (Resend, mock mode). |
| 16 | "Record a win" is a Server Action (`src/app/(dashboard)/overview/actions.ts`) rather than `POST /api/wins`. | Same validation and RLS; simpler for the dialog. The API route can wrap it when an external caller needs it. |
| 17 | Enquiries in Phase 1 is a list filtered by pipeline stage. The 3-column inbox is Phase 2 (spec 22). Supervisor, Workflows, Automations, Integrations and Reports are placeholders that say which phase delivers them. | Phase 1 scope. |
| 18 | Platform admins can open any workspace from `/admin/workspaces` (RLS already lets them read every tenant). Impersonation auditing is deferred to Phase 4 with the support tooling. | Spec 2.1 mentions audited read-only impersonation; not in the Phase 1 acceptance list. |
| 19 | Tenant hint also resolves `*.localhost` (e.g. `summit-ridge.localhost:3000`) and ignores `*.vercel.app`. | Easy local testing of subdomain branding; preview URLs are not tenant domains. |
| 20 | Migration files keep the spec's names (`0001_…`). The Supabase CLI accepts them as versions `0001`–`0011`. | Matches spec section 5. |
