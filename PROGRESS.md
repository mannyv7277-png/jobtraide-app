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

- [ ] Not started

## Phase 4 — Money, reports, polish, launch readiness

- [ ] Not started
