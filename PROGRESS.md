# Progress

Mirrors `CLAUDE_BUILD_SPEC.md` section 22.

## Phase 1 — Foundation, white-label shell, CRM UI with seed data

- [x] 1. Scaffold Next.js 15 + TS strict + Tailwind; lint / typecheck / test scripts
- [x] 2. Supabase local setup; migrations 0001–0011; RLS; generated types (`src/types/database.ts`)
- [x] 3. Auth (password + magic link, invite accept), workspace membership, tenant resolution middleware, branding → CSS vars
- [x] 4. Trade presets (all 10) + `provision_workspace`
- [x] 5. App shell & sidebar (Screen 1), ⌘K search
- [x] 6. Overview (Screen 2) with Record a win
- [x] 7. List pages: clients (+ detail), enquiries list, field team, tasks, invoices, quote review, finance; settings (company, branding, divisions & terminology, team)
- [x] 8. Seed script with two demo workspaces
- [x] 9. Platform admin onboarding wizard

Acceptance:

- [x] Two demo tenants show different logos, names, colors, divisions, terminology (Summit Ridge Builders vs Desert Bloom Landscaping: "Field team" vs "Crews", blue vs desert-orange theme)
- [x] User of tenant A cannot read tenant B data (`pnpm check:rls`: 36 tenant tables + workspaces + profiles; also opening another tenant's client URL returns 404)
- [x] Overview KPIs/charts computed from DB; division filter works; Record a win updates charts
- [x] Sidebar badges and seat meter correct; mobile layout usable (drawer under 1024px)
- [x] `pnpm lint && pnpm typecheck && pnpm test` pass

Not yet: hosted Supabase project (see DECISIONS #1), Playwright E2E suite (spec 21; added when Phase 2 flows exist).

## Phase 2 — Inbox, channels, agents, Supervisor & approvals

- [x] Enquiries 3-column inbox (Screen 7): realtime, ✦ AI badge, take over / hand back, held drafts with Edit / Decline / Approve, internal notes, simulator (mock mode)
- [x] Channel adapters with mock mode; Twilio voice / SMS / WhatsApp / status webhooks (signature checked); website lead webhook
- [x] Agent runtime, prompts (spec 12.2 / 12.4), tools with per-agent allowlists, `ai_usage` logging, mock agent
- [x] Supervisor guardrail (all 7 steps) + approval execution (exactly once)
- [x] Supervisor screen (Screen 4), Agent settings drawer (Screen 5), new custom agent, Activity log filters, editable Supervisor rules, Integrations page
- [x] Inngest jobs: inbound reply, missed-call text-back, lead received, queued sends, approval execution, sweeps (queued, expiry, circuit breaker)
- [x] Acceptance criteria covered by `tests/integration/phase2-acceptance.test.ts` (runs against the Supabase stack locally and in CI)

Not yet: real Twilio / Resend / Anthropic traffic (needs keys, see .env.example), Playwright E2E suite.

## Phase 3 — Automations, workflow builder, scheduled jobs, integrations

- [x] Automations grid (Screen 3): ROI stats from `workflow_runs`, category tabs with counts, toggles that gate runs, Open, Build with AI
- [x] Workflow builder (Screen 6): all node types, palette, inspector, validation, save/publish/pause, Test workflow dry run with step outputs and draft messages
- [x] Workflow executor on Inngest (resumable runs, waits, approvals) and the 18 automation templates, provisioned per workspace
- [x] Nurture/sequence cadences, appointment reminders, 6 AM weather check, sub insurance watch, daily client updates, invoice reminders, review requests
- [x] Google Calendar OAuth (busy times + event sync), OpenWeatherMap (mock forecast without a key), inbound supplier email parsing, Meta and Google lead webhooks
- [x] Live notifications bell
- [x] Acceptance tests: `tests/integration/phase3-acceptance.test.ts` (seed workflow dry + live run, toggle gating, 6 AM weather, supplier 5% flag, Build with AI)
- [x] Merged as PR #3

## Phase 4 — Money, reports, polish, launch readiness

- [x] Stripe payment links (client portal page per invoice, fresh Checkout Session per payment) and signed webhook; idempotent `record_invoice_payment`; receipt automation fires on payment
- [x] QuickBooks Online OAuth and one-way sync of invoices and payments (demo connect in mock mode)
- [x] Reports page (`/reports`): leads by source, conversion to site visit, quote win rate, revenue by division, automation ROI, AI usage/cost; CSV export
- [x] Client portal: quote view + accept (typed name) / decline, invoice view + pay, tenant branding
- [x] Settings → Domains: custom app address with DNS (CNAME) check, email sending domain (Resend) records and verification
- [x] Platform admin → AI usage: cost, calls and tokens per workspace per month
- [x] Error monitoring (`instrumentation.ts`, error boundaries, optional alert webhook), security headers, loading skeleton, skip link
- [x] `docs/DEPLOYMENT.md` and `docs/ONBOARDING.md`
- [x] Acceptance tests: `tests/integration/phase4-acceptance.test.ts` (Stripe test-mode payment → paid + receipt automation, retries, partial payments, portal accept, QuickBooks ids, reports vs database totals)
- [ ] Production deploy with two tenants on separate subdomains/custom domains: hosted Supabase project `jobtraide` is created and migrated; Cloudflare Workers setup is in the repo; waiting on the owner's Cloudflare account steps (docs/DEPLOYMENT.md §2) and the first deploy

## After Phase 4 — Payment options

- [x] Connect with Stripe (Accounts v2, Stripe-hosted onboarding, direct charges, Connect webhook, optional platform fee)
- [x] Record payment for checks, cash, Zelle, bank transfers (migration 0017)
- [x] Other ways to pay: instructions and an outside payment link on the invoice portal page
- [x] Tests: `tests/unit/payments.test.ts`, `tests/integration/payments-acceptance.test.ts`
- [ ] Hosted DB: apply migration 0017; production: Connect enabled on the platform Stripe account and both webhook secrets set
