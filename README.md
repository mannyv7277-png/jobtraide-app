# Job Traide

White-label, multi-tenant CRM + AI agent operations platform for trade and contractor businesses. The full build spec is in [CLAUDE_BUILD_SPEC.md](CLAUDE_BUILD_SPEC.md); progress is in [PROGRESS.md](PROGRESS.md) and choices in [DECISIONS.md](DECISIONS.md).

## Run it locally

Requirements: Node 22, pnpm 10, Docker (for the Supabase local stack).

```bash
pnpm install
pnpm db:start                     # Supabase local stack; applies supabase/migrations
cp .env.example .env.local        # fill NEXT_PUBLIC_SUPABASE_URL / ANON_KEY / SERVICE_ROLE_KEY / DATABASE_URL from `pnpm supabase status`
pnpm seed                         # two demo workspaces + platform admin
pnpm dev                          # http://localhost:3000
```

Demo logins are printed by the seed (`jordan@summitridge.example.com`, `alex@desertbloom.example.com`, `admin@example.com`). Try `http://summit-ridge.localhost:3000/login` to see tenant branding on the login page.

## Checks

```bash
pnpm lint && pnpm typecheck && pnpm test
pnpm check:rls                    # tenant isolation across every tenant table
```

`pnpm test` also runs the RLS isolation test when `DATABASE_URL` is set. Without Docker you can test against plain Postgres: `DATABASE_URL=postgres://… pnpm db:reset:plain` (uses `supabase/local/auth_stub.sql`).

## Deploying to a hosted Supabase project

```bash
pnpm supabase link --project-ref <ref>
pnpm supabase db push             # applies supabase/migrations
DATABASE_URL=… SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… pnpm seed   # optional demo data
```
