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

## AI agents, messaging and jobs

Everything runs in **mock mode** by default (`INTEGRATIONS_MODE=mock`): messages are stored and shown in the inbox but nothing leaves the app, and without `ANTHROPIC_API_KEY` a deterministic mock lead responder answers. On `/enquiries`, **Simulate a customer** fakes a missed call or an inbound text.

- **Background jobs (Inngest):** with no `INNGEST_EVENT_KEY` / `INNGEST_DEV`, jobs run inline and a cron-style sweep is skipped. To run the real queue locally: `npx inngest-cli@latest dev -u http://localhost:3000/api/inngest` and set `INNGEST_DEV=1`.
- **Twilio:** set `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_WEBHOOK_BASE_URL` and `INTEGRATIONS_MODE=live`, enter the business number on `/integrations`, and paste the webhook URLs shown there into the Twilio console.
- **Website leads:** POST JSON or form data to `/api/webhooks/leads/website` with the workspace's lead key (shown on `/integrations`).
- **Automations and workflows:** each of the 18 automations is a workflow (`/automations`, `/workflows`). Test workflow runs a dry run; Build with AI makes a draft. In mock mode, `POST /api/dev/tick` (optionally `{"only":"weather"}`) runs the scheduled automations now and resumes due runs.
- **Google Calendar:** set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` (`…/api/integrations/google/callback`) and `APP_ENCRYPTION_KEY`, then Connect on `/integrations`.
- **Weather:** set `OPENWEATHER_API_KEY` (One Call 3.0) and the location on `/integrations`. Without a key, `workspaces.weather.mock_forecast` is used.
- **Lead ads:** Meta posts to `/api/webhooks/leads/meta` (`META_APP_SECRET`, `META_VERIFY_TOKEN`, `META_PAGE_ACCESS_TOKEN`; link the page ID on `/integrations`). Google lead forms post to `/api/webhooks/leads/google` with the workspace's Google key.
- **Supplier emails:** point Postmark inbound at `/api/webhooks/email/inbound` (basic auth password `POSTMARK_INBOUND_WEBHOOK_SECRET`) and set `INBOUND_EMAIL_DOMAIN`; suppliers write to `suppliers+{workspace-slug}@` that domain.
- **Payments (Stripe):** every invoice's payment link is `/portal/invoice/{token}` (copy it from Invoices or the client page). In mock mode, Pay records a demo payment. Live: set `STRIPE_SECRET_KEY` and a webhook to `/api/webhooks/stripe` with `STRIPE_WEBHOOK_SECRET`. Turn on *Payment received → thank you* to send receipts.
- **Client quote portal:** `/portal/quote/{token}` (copy from the client page) shows the quote with the tenant's branding and lets the client accept or decline.
- **QuickBooks Online:** `QBO_CLIENT_ID`, `QBO_CLIENT_SECRET`, `QBO_REDIRECT_URI` (`…/api/integrations/quickbooks/callback`), `QBO_ENVIRONMENT`; Connect and Sync now on `/integrations` (Connect (demo) in mock mode).
- **Reports:** `/reports` (monthly, CSV export). **Domains:** Settings → Domains. **Platform AI cost:** `/admin/usage`.
- Every agent send or money action goes through the Supervisor guardrail (`src/lib/supervisor`).

## Checks

```bash
pnpm lint && pnpm typecheck && pnpm test
pnpm check:rls                    # tenant isolation across every tenant table
```

`pnpm test` also runs the RLS isolation test when `DATABASE_URL` is set, and the Phase 2–4 acceptance suites (`tests/integration`) when `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` point at a Supabase stack. Without Docker you can test against plain Postgres: `DATABASE_URL=postgres://… pnpm db:reset:plain` (uses `supabase/local/auth_stub.sql`).

## Deploying

Full production steps (Cloudflare Workers, Supabase, Inngest, DNS, every integration) are in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md); setting up a new client is in [docs/ONBOARDING.md](docs/ONBOARDING.md).

### Hosted Supabase project

```bash
pnpm supabase link --project-ref <ref>
pnpm supabase db push             # applies supabase/migrations
DATABASE_URL=… SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… pnpm seed   # optional demo data
```
