# CLAUDE_BUILD_SPEC.md — White-Label AI Agent CRM for Trade & Contractor Businesses

> Drop this file into the root of a new, empty repo and open it with Claude Code.
> It is the single source of truth for the build. Where this file and your assumptions disagree, follow this file. Where this file is silent, choose the simplest option that fits the patterns here and note the choice in `DECISIONS.md`.

**Product owner:** Manny Valencia — MVP Websites / Valcedo Solutions LLC
**Product type:** Multi-tenant, white-labeled CRM + AI agent operations platform for US trade-services businesses (general contractors, roofers, landscapers, concrete, flooring, HVAC, plumbing, electrical, painting, cleaning, and others).
**Reference product:** "Halden Build – Control centre" (Instagram reel by @mattxwebb). We clone its UX and improve it: US/USD defaults, any trade, white-label branding, multi-tenant isolation.

---

## Table of Contents

0. [Start Here — Instructions for Claude Code](#0-start-here--instructions-for-claude-code)
1. [Product Overview & What the Reference App Does](#1-product-overview--what-the-reference-app-does)
2. [White-Label & Multi-Tenant Architecture](#2-white-label--multi-tenant-architecture)
3. [Universal Trade Presets](#3-universal-trade-presets)
4. [Tech Stack & Packages](#4-tech-stack--packages)
5. [Repository Structure](#5-repository-structure)
6. [Database Schema (Postgres / Supabase)](#6-database-schema-postgres--supabase)
7. [Row-Level Security](#7-row-level-security)
8. [Design System & White-Label Theming](#8-design-system--white-label-theming)
9. [UI Specs — The 7 Core Screens](#9-ui-specs--the-7-core-screens)
10. [Supporting Screens](#10-supporting-screens)
11. [The 18 Automations Catalog](#11-the-18-automations-catalog)
12. [AI Agents — Runtime, Prompts & Tools](#12-ai-agents--runtime-prompts--tools)
13. [Supervisor Guardrail Middleware](#13-supervisor-guardrail-middleware)
14. [Workflow Engine (React Flow graph → Inngest)](#14-workflow-engine-react-flow-graph--inngest)
15. [Channels & Integrations](#15-channels--integrations)
16. [API Routes & Webhooks](#16-api-routes--webhooks)
17. [Background Jobs (Inngest Functions)](#17-background-jobs-inngest-functions)
18. [Environment Variables](#18-environment-variables)
19. [Seed Data](#19-seed-data)
20. [Security, Compliance & Safety](#20-security-compliance--safety)
21. [Testing](#21-testing)
22. [Phased Build Plan & Acceptance Criteria](#22-phased-build-plan--acceptance-criteria)
23. [Deployment & Onboarding a New Client](#23-deployment--onboarding-a-new-client)

---

## 0. Start Here — Instructions for Claude Code

1. Read this entire file before writing code.
2. Create `DECISIONS.md` (log of choices/assumptions) and `PROGRESS.md` (checklist mirroring Section 22).
3. Confirm Phase 1 scope in a short message before starting (list what you will build and anything unclear). Then build **step by step**, one phase at a time.
4. Work in this order inside each phase: migrations → RLS → seed → server logic → UI → tests → manual check.
5. After each phase: run `pnpm lint && pnpm typecheck && pnpm test`, run the seed, start the app, and verify every acceptance criterion for that phase. Update `PROGRESS.md`. Stop and report at the end of each phase; do not start the next phase until the owner approves.
6. Never hardcode a company name, logo, color, currency, timezone, trade, or division in UI code. Everything tenant-specific comes from the `workspaces` row (Section 2).
7. Never let an AI agent send an outbound message or change money-related state without passing through the Supervisor guardrail (Section 13). This is non-negotiable.
8. External services (Twilio, Resend, Anthropic, etc.) must have a **mock mode** (`INTEGRATIONS_MODE=mock`) so the app runs and demos locally with no paid accounts. Mock mode logs the message to `messages`/`activity_logs` instead of sending.
9. Use TypeScript strict mode. Use Zod for all API input validation and all agent tool inputs/outputs.

---

## 1. Product Overview & What the Reference App Does

### 1.1 One-paragraph summary
A contractor's CRM (clients, enquiries, jobs, quotes, invoices, field team) with an **AI operations layer** on top: 8 specialist AI agents that answer leads, follow up, schedule, chase payments, write site updates, read supplier emails and ask for reviews; 18 toggleable automations; a **Supervisor** agent that watches every agent, routes work, enforces rules, and stops anything that needs the owner's decision into a **"Needs your OK"** queue; a visual **workflow builder**; and a unified **Enquiries** inbox where AI replies are badged.

### 1.2 Screens seen in the reference reel
| # | Screen | What it shows |
|---|---|---|
| 1 | App shell & sidebar | Dark blue→teal gradient sidebar; workspace card "Halden Build / Control centre"; grouped nav; seat meter "Business plan · 13 of 20 seats"; top search "Search clients, jobs, quotes, subbies… ⌘K"; avatar "James Rowe · Owner" |
| 2 | Overview | "Good afternoon, James", date + "8 things need you"; Contract value won bar chart (3/6/12 months) + "Record a win"; Value by division donut; 6 KPI tiles; Supervisor feed; On site today |
| 3 | Automations | "17 of 18 running"; ROI stat cards; category tabs; cards with icon, toggle, description, agent badge, run count, Open |
| 4 | Supervisor | Mode switch Autopilot / Ask before sending / Pause all + "New agent"; central Supervisor hub with metrics; 8 agent cards (Working / Needs you / Idle); Needs your OK cards (Approve/Decline); Rules it follows toggles; Supervisor decisions log |
| 5 | Agent settings drawer | Right slide-over: Identity, Instructions, Tone, Model, Channels, Workflows it runs, Hand-off rules, Pause / Save |
| 6 | Workflow builder | "New lead → qualify → book survey", run by Lead Responder; dotted canvas; Trigger → Create CRM card → AI Agent (with Model / Memory / Tool sub-nodes) → Condition → Book survey → Send confirmation / Hand to Nurture |
| 7 | Enquiries inbox | Thread list with channel icons and status chips; conversation with AI bubbles; details panel |

### 1.3 Improvements over the reference
- White-label per tenant (branding, domain, sender identities).
- Universal trade presets instead of UK construction divisions.
- USD and US formats by default; configurable.
- Full guardrail middleware with audit trail.
- Human takeover in the inbox that pauses the AI for that thread.
- Mock mode for demos and sales walkthroughs.
- Mobile-responsive layout (owners run businesses from their phones).

### 1.4 Core vocabulary (use these exact terms in UI)
- **Enquiry** = inbound lead conversation. **Contact** = person/company. **Job** = won work in progress.
- **Survey** = generic placeholder for the first on-site visit; the label comes from the trade preset (`terminology.site_visit`, e.g. "Estimate", "Walkthrough").
- **Division** = service line of the tenant (e.g. "Roof replacement", "Patio covers").
- **Subcontractor ("sub")** = outside trade hired by the tenant.
- **Supervisor** = the orchestrating AI. **Agent** = one of the 8 specialists.

---

## 2. White-Label & Multi-Tenant Architecture

### 2.1 Tenancy model
- One deployment (one Vercel project + one Supabase project) serves many **workspaces** (tenants).
- Every tenant-owned row carries `workspace_id`. RLS enforces isolation (Section 7).
- A user can belong to several workspaces (`workspace_members`). The active workspace is stored in a cookie `active_workspace_id` and validated against membership server-side.
- **Platform admin** (Manny / MVP Websites) is flagged by `profiles.is_platform_admin = true` and can create workspaces, impersonate for support (read-only by default, audited), and manage plans/seat limits.

### 2.2 Tenant resolution (custom domain / subdomain)
Middleware (`src/middleware.ts`) resolves the workspace in this order:
1. Custom domain: `Host` matches `workspaces.custom_domain` (e.g. `crm.acmeroofing.com`).
2. Subdomain: `<slug>.<PLATFORM_ROOT_DOMAIN>` matches `workspaces.slug` (e.g. `acme.crm.mvpwebsites.com`).
3. Otherwise: platform default branding; after login, the user's active workspace.

Put the resolved `workspace_slug`/`workspace_id` hint in a request header `x-workspace-hint` for server components. The hint only controls branding on public pages (login); data access always uses the authenticated membership.

### 2.3 Branding JSON (`workspaces.branding`)
```json
{
  "app_name": "Acme Roofing",
  "app_subtitle": "Control centre",
  "logo_url": "https://.../logo.svg",
  "logo_mark_url": "https://.../mark.svg",
  "favicon_url": "https://.../favicon.ico",
  "colors": {
    "sidebar_from": "#0B2A6B",
    "sidebar_via": "#0E4FA8",
    "sidebar_to": "#12A3B5",
    "primary": "#1F5FE0",
    "primary_foreground": "#FFFFFF",
    "accent": "#7C5CFF",
    "ai_badge": "#7C5CFF",
    "success": "#22B573",
    "warning": "#F5A524",
    "danger": "#EF4444",
    "chart_1": "#BFD3F7", "chart_2": "#8FB4F2", "chart_3": "#3E7BE6", "chart_4": "#1F5FE0"
  },
  "font": "Inter",
  "radius": "16px",
  "show_powered_by": true,
  "powered_by_label": "Powered by MVP Websites",
  "powered_by_url": "https://mvpwebsites.com",
  "login_background_url": null
}
```
- Render branding as CSS variables on `<html>` in the root layout (server-side, so no flash). See Section 8.
- Logos live in Supabase Storage bucket `branding/{workspace_id}/...` (public read).

### 2.4 Per-tenant configuration (`workspaces` columns + `settings` JSON)
| Setting | Column / key | Default |
|---|---|---|
| Company name | `name` | required |
| Currency | `currency` | `USD` |
| Locale | `locale` | `en-US` |
| Timezone | `timezone` (IANA) | `America/Los_Angeles` |
| Trade preset | `trade_preset` | `general_contracting` |
| Divisions | `divisions` jsonb array | from preset |
| Terminology | `terminology` jsonb | from preset |
| Service area | `service_area` jsonb `{ center_zip, radius_miles, zip_allowlist[], states[] }` | required at onboarding |
| Quiet hours | `quiet_hours` jsonb `{ start: "21:00", end: "08:00" }` | 9 PM–8 AM |
| Supervisor mode | `supervisor_mode` | `ask_before_sending` for new tenants (safe default); owner can switch to `autopilot` |
| Seat limit | `seat_limit` | per plan (e.g. 20) |
| Plan label | `plan_name` | `Business plan` |
| Twilio | `integrations.twilio` `{ account_sid, messaging_service_sid, phone_number, whatsapp_sender, auth_token_encrypted }` | none |
| Email | `integrations.email` `{ from_name, from_address, reply_to, inbound_address, domain_verified }` | none |
| Weather location | `weather` `{ lat, lon }` (geocoded from `center_zip`) | from service area |
| Calendar | `integrations.google_calendar` `{ calendar_id, refresh_token_encrypted }` | none |
| Owner display name for hand-offs | `owner_display_name` | workspace owner |

Secrets inside `integrations` are encrypted with `pgcrypto` (`pgp_sym_encrypt`) using `APP_ENCRYPTION_KEY`, or stored in Supabase Vault. Never send them to the browser.

### 2.5 Onboarding wizard (platform admin)
Route `/admin/workspaces/new` (platform admin only), steps:
1. Company: name, slug, trade preset, owner name/email (sends invite).
2. Branding: upload logo, pick colors (live preview of sidebar + dashboard).
3. Locale: currency, timezone, service area ZIP + radius.
4. Divisions & terminology: prefilled from preset, editable.
5. Agents: enable/disable each of the 8 agents; choose tone.
6. Automations: choose which of the 18 to turn on (defaults from preset).
7. Channels: Twilio numbers, email sender (can be skipped; mock mode until connected).
8. Review → Create. Creating a workspace runs `provision_workspace(workspace_id, trade_preset)` which seeds agents, supervisor rules, automations/workflows, divisions and sample pipeline stages.

---

## 3. Universal Trade Presets

### 3.1 Data model
Presets are code-defined (`src/config/trade-presets/*.ts`) and copied into the workspace at provisioning, so each tenant can edit them afterwards.

```ts
// src/config/trade-presets/types.ts
export type TradePresetKey =
  | "general_contracting" | "roofing" | "landscaping" | "concrete_masonry"
  | "flooring" | "hvac" | "plumbing" | "electrical" | "painting"
  | "cleaning_home_services" | "custom";

export interface Division { key: string; label: string; color?: string; weather_sensitive?: boolean; }

export interface QualificationQuestion {
  key: string;
  prompt: string;                 // what the agent asks, in natural language
  type: "text" | "number" | "choice" | "boolean" | "zip" | "photos" | "date";
  options?: string[];
  required: boolean;
}

export interface TradePreset {
  key: TradePresetKey;
  label: string;
  divisions: Division[];
  terminology: {
    site_visit: string;           // "Site survey" | "Estimate" | "Walkthrough" | "Inspection"
    job: string;                  // "Job" | "Project" | "Service"
    field_team: string;           // "Field team" | "Crews" | "Technicians" | "Cleaners"
    quote: string;                // "Quote" | "Estimate" | "Proposal"
    customer: string;             // "Client" | "Customer"
  };
  qualification_questions: QualificationQuestion[];
  budget_threshold_cents: number; // used by default lead workflow condition
  weather_sensitive: boolean;     // enables the 6 AM weather check automation by default
  weather_rules?: { rain_probability_pct: number; wind_mph?: number; temp_min_f?: number; temp_max_f?: number; heat_index_f?: number };
  recurring_service: boolean;     // cleaning, HVAC maintenance etc.
  default_agent_tone: "friendly_local" | "professional" | "warm_casual" | "concise_direct";
  default_automations_on: string[]; // automation keys (Section 11)
  pipeline_stages: string[];
}
```

### 3.2 Preset catalog
| Preset | Divisions (default) | Site visit term | Field team term | Weather-sensitive | Recurring |
|---|---|---|---|---|---|
| General Contracting | Kitchen remodels, Bathroom remodels, Additions, ADUs, Whole-home remodels, Commercial TI | Site walk | Field team | Partly (exterior/additions) | No |
| Roofing | Roof replacement, Roof repair, Tile roofing, Flat/commercial roofing, Gutters, Inspections | Roof inspection | Crews | Yes (rain, wind > 25 mph) | No |
| Landscaping / Hardscaping | Landscape design & install, Patio covers, Pavers, Outdoor kitchens, Irrigation, Maintenance, Artificial turf | Site visit | Crews | Yes (rain, heat index > 100°F) | Optional (maintenance) |
| Concrete / Masonry | Driveways, Patios, Foundations, Retaining walls, Stamped/decorative, Repairs | Site estimate | Crews | Yes (rain, temp < 40°F or > 95°F) | No |
| Flooring | Hardwood, LVP/Laminate, Tile, Carpet, Epoxy/garage, Refinishing | In-home measure | Installers | No | No |
| HVAC | AC install, AC repair, Heating, Maintenance plans, Ductwork, Indoor air quality | Diagnostic visit | Technicians | No (heat waves raise priority instead) | Yes |
| Plumbing | Repairs, Water heaters, Drain/sewer, Repipes, Fixtures, Emergency | Service call | Technicians | No | No |
| Electrical | Panel upgrades, EV chargers, Lighting, Rewiring, Generators, Troubleshooting | Site estimate | Electricians | No | No |
| Painting | Interior painting, Exterior painting, Cabinets, Commercial, Drywall repair | Color consultation | Crews | Exterior only (rain, humidity > 85%) | No |
| Cleaning / Home Services | Recurring house cleaning, Deep cleaning, Move-in/move-out, Post-construction, Commercial/janitorial, Add-ons | Walkthrough | Cleaners | No | Yes |

Default pipeline stages (all presets): `New enquiry → Contacted → Qualified → {site_visit} booked → {site_visit} done → Quote sent → Negotiation → Won → In progress → Completed → Review requested → Lost`.

### 3.3 Qualification questions (examples)
**All presets (always included):** name, service address ZIP (check against service area), best contact channel, timeline, photos (optional).

- **General contracting:** project type (division), own the property?, rough budget range, plans/architect drawings?, HOA approval needed?
- **Roofing:** roof type (tile/shingle/flat), approximate age, active leak?, insurance claim?, stories.
- **Landscaping:** project type, approximate area (sq ft), HOA?, irrigation existing?
- **Concrete:** area type, approximate sq ft, remove existing concrete?, access for trucks.
- **Flooring:** rooms/sq ft, material preference, remove old flooring?, occupied during install?
- **HVAC:** system type, issue or replacement, system age, emergency (no cooling/heating)?, maintenance plan interest.
- **Plumbing:** issue description, emergency (active leak/backup)?, water shut off?, property type.
- **Electrical:** request type, panel brand/amps if known, urgent hazard (sparks/burning smell → hand off immediately, advise emergency services if danger).
- **Painting:** interior/exterior, rooms or sq ft, color chosen?, move-out date.
- **Cleaning:** home size (beds/baths/sq ft), frequency (one-time/weekly/biweekly/monthly), pets, preferred days.

### 3.4 Terminology usage rule
UI strings that mention the site visit, job, field team, quote or customer must use `t(terminology.<key>)` from a small helper (`src/lib/tenant/terminology.ts`). Example: sidebar "Field Team" renders the preset's `field_team` label. Automation names use templates, e.g. `"{site_visit} reminders + no-show rebook"`.

### 3.5 Agent tone presets
| Tone key | Description injected into prompt |
|---|---|
| `friendly_local` | "Speak like a friendly local contractor. Warm, short, plain words. No corporate jargon." |
| `professional` | "Polite, professional, clear. Full sentences. No slang." |
| `warm_casual` | "Friendly and casual, like texting a neighbor. Contractions are fine." |
| `concise_direct` | "Brief and to the point. One question at a time." |

---

## 4. Tech Stack & Packages

| Layer | Choice | Notes |
|---|---|---|
| Framework | **Next.js 15** (App Router, React Server Components, Server Actions), **TypeScript** strict | Deploy on Vercel |
| Styling | **Tailwind CSS** + **shadcn/ui** | CSS variables for white-label |
| Charts | **Recharts** | Bar chart, donut |
| Workflow canvas | **@xyflow/react** (React Flow v12) | Visual builder |
| Database | **Supabase Postgres** | Migrations via Supabase CLI |
| Auth | **Supabase Auth** (email magic link + password; Google optional) | `@supabase/ssr` |
| Realtime | **Supabase Realtime** | Inbox, Supervisor feed, approvals, agent status |
| Storage | **Supabase Storage** | Branding, site photos, quote PDFs, supplier attachments |
| AI | **@anthropic-ai/sdk** | Sonnet for fast agent turns; Opus for Supervisor reviews & complex parsing (supplier quotes, Build with AI) |
| Jobs / durable workflows | **Inngest** (primary) | Scheduled crons, multi-day sequences, retries, `step.sleepUntil`, `step.waitForEvent` |
| SMS / Voice / WhatsApp | **Twilio** | Missed-call voice webhook, Programmable SMS, WhatsApp Business sender |
| Outbound email | **Resend** | Per-tenant verified domain |
| Inbound email | **Postmark Inbound** (primary) or **Cloudflare Email Workers** | Supplier email parsing |
| Calendar | **Google Calendar API** (`googleapis`) | Survey booking |
| Weather | **OpenWeatherMap** (One Call 3.0) | 6 AM weather check |
| Payments / accounting | **Stripe** + **QuickBooks Online** | Phase 4 |
| Validation | **zod** | Everywhere |
| Forms | **react-hook-form** + `@hookform/resolvers` | |
| Dates | **date-fns** + **date-fns-tz** | Workspace timezone |
| Command palette | **cmdk** | ⌘K search |
| Tables | **@tanstack/react-table** | Lists |
| Drag & drop (kanban) | **@dnd-kit/core** | Pipeline board (optional) |
| Testing | **Vitest**, **@testing-library/react**, **Playwright** | |
| Package manager | **pnpm** | |

### 4.1 Install commands
```bash
pnpm create next-app@15 . --ts --tailwind --eslint --app --src-dir --import-alias "@/*"
pnpm add @supabase/supabase-js @supabase/ssr @anthropic-ai/sdk inngest twilio resend googleapis \
  @xyflow/react recharts zod react-hook-form @hookform/resolvers date-fns date-fns-tz cmdk \
  @tanstack/react-table @dnd-kit/core lucide-react sonner next-themes clsx tailwind-merge class-variance-authority
pnpm add -D supabase vitest @testing-library/react @playwright/test prettier prettier-plugin-tailwindcss
pnpm dlx shadcn@latest init
pnpm dlx shadcn@latest add button card badge avatar dialog sheet dropdown-menu input textarea select switch \
  tabs tooltip popover command separator scroll-area progress skeleton table toast sonner label checkbox \
  radio-group alert-dialog
```
Pin versions in `package.json` after install. If a library's API differs from examples here, follow the installed version's docs and note it in `DECISIONS.md`.

### 4.2 Model configuration
- `ANTHROPIC_MODEL_FAST` → default for agent conversation turns (Sonnet class).
- `ANTHROPIC_MODEL_SMART` → Supervisor reviews, supplier quote parsing, "Build with AI" workflow generation (Opus class).
- Do not hardcode model IDs in code; read from env, with a fallback constant in `src/lib/ai/models.ts` that is easy to update. The agent drawer's Model dropdown offers: `Fast (Sonnet)`, `Best (Opus)`, `Workspace default`.

---

## 5. Repository Structure

```
.
├── CLAUDE_BUILD_SPEC.md
├── CLAUDE.md                       # short pointer: "Follow CLAUDE_BUILD_SPEC.md"
├── DECISIONS.md
├── PROGRESS.md
├── .env.example
├── middleware.ts -> src/middleware.ts
├── supabase/
│   ├── config.toml
│   ├── migrations/
│   │   ├── 0001_extensions_and_enums.sql
│   │   ├── 0002_workspaces_and_members.sql
│   │   ├── 0003_crm_core.sql
│   │   ├── 0004_money.sql
│   │   ├── 0005_messaging.sql
│   │   ├── 0006_agents_and_supervisor.sql
│   │   ├── 0007_workflows.sql
│   │   ├── 0008_ops_and_logs.sql
│   │   ├── 0009_rls.sql
│   │   ├── 0010_functions_views_triggers.sql
│   │   └── 0011_realtime.sql
│   └── seed.sql                    # optional; TS seed preferred (scripts/seed.ts)
├── scripts/
│   ├── seed.ts                     # demo workspace + data
│   ├── provision-workspace.ts      # CLI onboarding
│   └── check-rls.ts                # verifies tenant isolation
├── src/
│   ├── middleware.ts               # tenant resolution + auth session refresh
│   ├── app/
│   │   ├── layout.tsx              # loads branding → CSS vars
│   │   ├── globals.css
│   │   ├── (auth)/
│   │   │   ├── login/page.tsx
│   │   │   ├── invite/[token]/page.tsx
│   │   │   └── auth/callback/route.ts
│   │   ├── (dashboard)/
│   │   │   ├── layout.tsx          # AppShell: sidebar + topbar
│   │   │   ├── overview/page.tsx
│   │   │   ├── reports/page.tsx
│   │   │   ├── tasks/page.tsx
│   │   │   ├── field-team/page.tsx
│   │   │   ├── clients/page.tsx
│   │   │   ├── clients/[id]/page.tsx
│   │   │   ├── enquiries/page.tsx
│   │   │   ├── enquiries/[threadId]/page.tsx
│   │   │   ├── announcements/page.tsx
│   │   │   ├── quote-review/page.tsx
│   │   │   ├── finance/page.tsx
│   │   │   ├── invoices/page.tsx
│   │   │   ├── supervisor/page.tsx
│   │   │   ├── workflows/page.tsx
│   │   │   ├── workflows/[id]/page.tsx      # builder
│   │   │   ├── automations/page.tsx
│   │   │   ├── automations/[id]/page.tsx
│   │   │   ├── activity-log/page.tsx
│   │   │   ├── integrations/page.tsx
│   │   │   └── settings/
│   │   │       ├── page.tsx                 # company & locale
│   │   │       ├── branding/page.tsx
│   │   │       ├── team/page.tsx
│   │   │       ├── divisions/page.tsx
│   │   │       └── supervisor-rules/page.tsx
│   │   ├── admin/                            # platform admin (MVP Websites)
│   │   │   ├── workspaces/page.tsx
│   │   │   └── workspaces/new/page.tsx
│   │   ├── portal/quote/[token]/page.tsx     # public client quote view/accept (Phase 3/4)
│   │   └── api/
│   │       ├── inngest/route.ts
│   │       ├── search/route.ts
│   │       ├── wins/route.ts
│   │       ├── enquiries/[threadId]/messages/route.ts
│   │       ├── enquiries/[threadId]/takeover/route.ts
│   │       ├── approvals/[id]/decision/route.ts
│   │       ├── agents/[id]/route.ts
│   │       ├── agents/[id]/pause/route.ts
│   │       ├── supervisor/mode/route.ts
│   │       ├── supervisor/rules/[id]/route.ts
│   │       ├── automations/[id]/toggle/route.ts
│   │       ├── workflows/[id]/route.ts
│   │       ├── workflows/[id]/test/route.ts
│   │       ├── workflows/build-with-ai/route.ts
│   │       ├── webhooks/
│   │       │   ├── twilio/voice/route.ts
│   │       │   ├── twilio/voice/status/route.ts
│   │       │   ├── twilio/sms/route.ts
│   │       │   ├── twilio/whatsapp/route.ts
│   │       │   ├── twilio/status/route.ts
│   │       │   ├── leads/website/route.ts
│   │       │   ├── leads/meta/route.ts
│   │       │   ├── leads/google/route.ts
│   │       │   ├── email/inbound/route.ts
│   │       │   ├── stripe/route.ts
│   │       │   └── quickbooks/route.ts
│   │       └── integrations/google/callback/route.ts
│   ├── components/
│   │   ├── ui/                     # shadcn
│   │   ├── shell/                  # Sidebar, Topbar, CommandSearch, NotificationsMenu, UserMenu, SeatMeter, MobileNav
│   │   ├── overview/               # GreetingHeader, RevenueWonChart, DivisionDonut, KpiCard, SupervisorFeed, OnSiteToday, RecordWinDialog
│   │   ├── automations/            # AutomationStats, CategoryTabs, AutomationCard
│   │   ├── supervisor/             # ModeSwitch, SupervisorHub, AgentStatusCard, ApprovalCard, RulesPanel, DecisionsLog
│   │   ├── agents/                 # AgentSettingsDrawer
│   │   ├── workflows/              # WorkflowCanvas, nodes/*, NodePalette, NodeInspector, TestRunPanel, BuildWithAIDialog
│   │   ├── enquiries/              # ThreadList, MessageStream, MessageBubble, AiBadge, Composer, ContactPanel
│   │   └── shared/                 # Money, RelativeTime, EmptyState, StatusDot, ChannelIcon
│   ├── config/
│   │   ├── trade-presets/          # one file per preset + index.ts + types.ts
│   │   ├── automations.ts          # 18 automation definitions
│   │   ├── agents.ts               # 8 agent defaults
│   │   └── nav.ts
│   ├── lib/
│   │   ├── supabase/               # client.ts, server.ts, admin.ts (service role, server only)
│   │   ├── tenant/                 # resolve.ts, branding.ts, terminology.ts, format.ts (money/date)
│   │   ├── ai/
│   │   │   ├── anthropic.ts
│   │   │   ├── models.ts
│   │   │   └── usage.ts            # token + cost logging
│   │   ├── agents/
│   │   │   ├── runtime.ts          # tool-use loop
│   │   │   ├── context.ts          # builds workspace/contact context
│   │   │   ├── registry.ts
│   │   │   ├── prompts/
│   │   │   │   ├── shared.ts       # shared guardrail preamble
│   │   │   │   ├── lead-responder.ts
│   │   │   │   ├── nurture.ts
│   │   │   │   ├── sequence.ts
│   │   │   │   ├── scheduler.ts
│   │   │   │   ├── payments.ts
│   │   │   │   ├── site-ops.ts
│   │   │   │   ├── supplier.ts
│   │   │   │   ├── reputation.ts
│   │   │   │   └── supervisor.ts
│   │   │   └── tools/              # one file per tool group + index.ts
│   │   ├── supervisor/
│   │   │   ├── guard.ts            # executeGuardedAction()
│   │   │   ├── checks/             # killSwitch.ts, quietHours.ts, unanswered.ts, moneyEscalation.ts, circuitBreaker.ts, mode.ts, consent.ts
│   │   │   ├── approvals.ts        # create/decide/execute approvals
│   │   │   └── decisions.ts
│   │   ├── workflows/
│   │   │   ├── schema.ts           # zod graph schema
│   │   │   ├── validate.ts
│   │   │   ├── executor.ts
│   │   │   ├── nodes/              # handlers per node type
│   │   │   └── templates/          # seed graphs incl. new-lead-qualify-book
│   │   ├── channels/
│   │   │   ├── types.ts            # ChannelAdapter interface
│   │   │   ├── twilio-sms.ts
│   │   │   ├── twilio-whatsapp.ts
│   │   │   ├── email-resend.ts
│   │   │   ├── voice.ts
│   │   │   └── mock.ts
│   │   ├── integrations/           # google-calendar.ts, weather.ts, stripe.ts, quickbooks.ts, inbound-email.ts
│   │   ├── metrics/                # overview.ts, automations.ts, supervisor.ts
│   │   └── utils/
│   ├── inngest/
│   │   ├── client.ts
│   │   ├── events.ts               # typed event catalog
│   │   └── functions/              # see Section 17
│   └── types/
│       ├── database.ts             # generated: supabase gen types typescript
│       └── domain.ts
└── tests/
    ├── unit/
    ├── rls/
    └── e2e/
```

---

## 6. Database Schema (Postgres / Supabase)

Conventions: `uuid` primary keys (`gen_random_uuid()`), `created_at`/`updated_at timestamptz`, money stored as **integer cents** (`bigint`) + workspace currency, phone numbers stored E.164, all tenant tables have `workspace_id uuid not null references workspaces(id) on delete cascade` and an index on it.

### 6.1 Extensions & enums — `0001_extensions_and_enums.sql`
```sql
create extension if not exists "pgcrypto";
create extension if not exists "pg_trgm";

create type member_role as enum ('owner', 'admin', 'office', 'field', 'viewer');
create type supervisor_mode as enum ('autopilot', 'ask_before_sending', 'paused');
create type contact_type as enum ('lead', 'client', 'past_client', 'supplier', 'subcontractor', 'other');
create type channel_type as enum ('sms', 'whatsapp', 'email', 'voice', 'web', 'meta', 'google', 'internal');
create type message_direction as enum ('inbound', 'outbound');
create type message_status as enum ('queued', 'pending_approval', 'sent', 'delivered', 'read', 'failed', 'cancelled', 'draft');
create type agent_key as enum ('lead_responder', 'nurture', 'sequence', 'scheduler', 'payments', 'site_ops', 'supplier', 'reputation', 'supervisor', 'custom');
create type agent_status as enum ('working', 'needs_you', 'idle', 'paused', 'error');
create type model_tier as enum ('fast', 'best', 'workspace_default');
create type approval_status as enum ('pending', 'approved', 'declined', 'expired', 'cancelled');
create type approval_kind as enum ('send_message', 'late_fee', 'discount', 'reschedule', 'price_change', 'purchase_order', 'refund', 'other');
create type workflow_status as enum ('draft', 'active', 'paused', 'archived');
create type run_status as enum ('queued', 'running', 'waiting', 'needs_approval', 'succeeded', 'failed', 'cancelled', 'skipped');
create type automation_category as enum ('leads', 'nurture_sequences', 'jobs_site', 'money', 'reviews');
create type job_status as enum ('scheduled', 'in_progress', 'on_hold', 'completed', 'cancelled');
create type quote_status as enum ('draft', 'in_review', 'sent', 'viewed', 'accepted', 'declined', 'expired');
create type invoice_status as enum ('draft', 'sent', 'partially_paid', 'paid', 'overdue', 'void');
create type task_status as enum ('open', 'in_progress', 'done', 'cancelled');
create type actor_type as enum ('user', 'agent', 'supervisor', 'system', 'contact');
```

### 6.2 Workspaces & members — `0002_workspaces_and_members.sql`
```sql
create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  avatar_url text,
  phone text,
  is_platform_admin boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table workspaces (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{3,40}$'),
  name text not null,
  custom_domain text unique,
  branding jsonb not null default '{}'::jsonb,
  trade_preset text not null default 'general_contracting',
  divisions jsonb not null default '[]'::jsonb,        -- Division[]
  terminology jsonb not null default '{}'::jsonb,
  qualification_questions jsonb not null default '[]'::jsonb,
  currency char(3) not null default 'USD',
  locale text not null default 'en-US',
  timezone text not null default 'America/Los_Angeles',
  service_area jsonb not null default '{}'::jsonb,
  weather jsonb not null default '{}'::jsonb,          -- { lat, lon, rules }
  quiet_hours jsonb not null default '{"start":"21:00","end":"08:00"}'::jsonb,
  supervisor_mode supervisor_mode not null default 'ask_before_sending',
  owner_display_name text,
  plan_name text not null default 'Business plan',
  seat_limit int not null default 20,
  integrations jsonb not null default '{}'::jsonb,     -- encrypted secrets inside
  settings jsonb not null default '{}'::jsonb,         -- misc feature flags, ROI assumptions
  is_demo boolean not null default false,
  suspended_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table workspace_members (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  role member_role not null default 'office',
  display_name text,
  title text,                                          -- "Owner", "Office manager"
  created_at timestamptz not null default now(),
  unique (workspace_id, user_id)
);
create index on workspace_members (user_id);

create table workspace_invites (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  email text not null,
  role member_role not null default 'office',
  token text not null unique,
  expires_at timestamptz not null,
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);

-- Field team / crews (may or may not have logins)
create table field_team_members (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  user_id uuid references profiles(id) on delete set null,
  full_name text not null,
  role_title text,                                     -- "Crew lead", "Installer"
  phone text,
  crew_name text,
  color text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index on field_team_members (workspace_id);
```

### 6.3 CRM core — `0003_crm_core.sql`
```sql
create table contacts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  type contact_type not null default 'lead',
  full_name text,
  company_name text,
  email text,
  phone text,                                          -- E.164
  address_line1 text,
  city text,
  state text,
  zip text,
  source text,                                         -- 'missed_call','website','meta_ads','google_lsa','referral','whatsapp',...
  preferred_channel channel_type,
  division_key text,
  tags text[] not null default '{}',
  sms_consent boolean not null default false,          -- TCPA
  sms_opted_out_at timestamptz,                         -- STOP
  email_opted_out_at timestamptz,
  do_not_contact boolean not null default false,
  last_inbound_at timestamptz,
  last_outbound_at timestamptz,
  last_activity_at timestamptz,
  notes text,
  custom jsonb not null default '{}'::jsonb,           -- preset qualification answers
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on contacts (workspace_id, phone);
create index on contacts (workspace_id, email);
create index on contacts (workspace_id, type);
create index on contacts using gin (full_name gin_trgm_ops);

create table pipeline_stages (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  key text not null,
  label text not null,
  position int not null,
  is_won boolean not null default false,
  is_lost boolean not null default false,
  unique (workspace_id, key)
);

-- An enquiry = a lead opportunity moving through the pipeline
create table enquiries (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  contact_id uuid not null references contacts(id) on delete cascade,
  stage_id uuid references pipeline_stages(id) on delete set null,
  division_key text,
  summary text,
  estimated_value_cents bigint,
  budget_cents bigint,
  qualification jsonb not null default '{}'::jsonb,    -- answers
  qualification_score int,                             -- 0-100
  qualified boolean,
  in_service_area boolean,
  assigned_user_id uuid references profiles(id) on delete set null,
  assigned_agent_id uuid,                              -- fk added after agents table
  ai_enabled boolean not null default true,            -- false = human takeover
  lost_reason text,
  won_at timestamptz,
  lost_at timestamptz,
  first_response_seconds int,                          -- for Avg first reply KPI
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on enquiries (workspace_id, stage_id);
create index on enquiries (workspace_id, created_at desc);

create table jobs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  contact_id uuid not null references contacts(id) on delete restrict,
  enquiry_id uuid references enquiries(id) on delete set null,
  title text not null,                                 -- "Rear kitchen extension"
  division_key text,
  status job_status not null default 'scheduled',
  contract_value_cents bigint not null default 0,
  budget_materials_cents bigint,
  site_address text,
  site_zip text,
  start_date date,
  end_date date,
  progress_pct int not null default 0 check (progress_pct between 0 and 100),
  weather_sensitive boolean not null default false,
  lead_field_member_id uuid references field_team_members(id) on delete set null,
  won_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on jobs (workspace_id, status);
create index on jobs (workspace_id, won_at);

create table job_assignments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  job_id uuid not null references jobs(id) on delete cascade,
  field_member_id uuid not null references field_team_members(id) on delete cascade,
  work_date date not null,
  task_label text,                                     -- "Pour", "Install", "Demo"
  outdoor boolean not null default false,
  unique (job_id, field_member_id, work_date)
);
create index on job_assignments (workspace_id, work_date);

create table job_updates (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  job_id uuid not null references jobs(id) on delete cascade,
  author_field_member_id uuid references field_team_members(id) on delete set null,
  author_user_id uuid references profiles(id) on delete set null,
  progress_pct int,
  notes text,
  photo_paths text[] not null default '{}',            -- storage paths
  shared_with_client_at timestamptz,
  created_at timestamptz not null default now()
);

create table appointments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  contact_id uuid not null references contacts(id) on delete cascade,
  enquiry_id uuid references enquiries(id) on delete set null,
  job_id uuid references jobs(id) on delete set null,
  kind text not null default 'site_visit',             -- site_visit | job_day | follow_up
  title text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  assigned_user_id uuid references profiles(id) on delete set null,
  assigned_field_member_id uuid references field_team_members(id) on delete set null,
  google_event_id text,
  status text not null default 'booked',               -- booked | confirmed | completed | no_show | cancelled | rescheduled
  reminder_24h_sent_at timestamptz,
  reminder_morning_sent_at timestamptz,
  booked_by_agent_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on appointments (workspace_id, starts_at);

create table tasks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  title text not null,
  description text,
  status task_status not null default 'open',
  priority text not null default 'normal',             -- low | normal | high | urgent
  due_at timestamptz,
  assigned_user_id uuid references profiles(id) on delete set null,
  created_by_agent_id uuid,
  contact_id uuid references contacts(id) on delete set null,
  enquiry_id uuid references enquiries(id) on delete set null,
  job_id uuid references jobs(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table announcements (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  title text not null,
  body text not null,
  audience text not null default 'all',                -- all | office | field
  author_user_id uuid references profiles(id) on delete set null,
  published_at timestamptz not null default now()
);
```

### 6.4 Money — `0004_money.sql`
```sql
create table quotes (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  number text not null,                                -- "Q-2039"
  contact_id uuid not null references contacts(id) on delete restrict,
  enquiry_id uuid references enquiries(id) on delete set null,
  job_id uuid references jobs(id) on delete set null,
  status quote_status not null default 'draft',
  subtotal_cents bigint not null default 0,
  discount_cents bigint not null default 0,
  tax_cents bigint not null default 0,
  total_cents bigint not null default 0,
  cost_cents bigint,                                   -- internal cost, for margin
  margin_pct numeric(5,2),
  line_items jsonb not null default '[]'::jsonb,       -- [{description, qty, unit, unit_price_cents, total_cents}]
  pdf_path text,
  public_token text unique,
  prepared_by_user_id uuid references profiles(id) on delete set null,
  reviewed_by_user_id uuid references profiles(id) on delete set null,
  sent_at timestamptz,
  viewed_at timestamptz,
  decided_at timestamptz,
  valid_until date,
  follow_up_step int not null default 0,               -- 0,1,2,3 for day 2/5/10 sequence
  last_follow_up_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, number)
);
create index on quotes (workspace_id, status);

create table invoices (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  number text not null,                                -- "INV-1042"
  contact_id uuid not null references contacts(id) on delete restrict,
  job_id uuid references jobs(id) on delete set null,
  quote_id uuid references quotes(id) on delete set null,
  stage_label text,                                    -- "Stage 3" progress billing
  status invoice_status not null default 'draft',
  amount_cents bigint not null,
  paid_cents bigint not null default 0,
  late_fee_cents bigint not null default 0,
  issued_on date,
  due_on date,
  paid_at timestamptz,
  reminder_count int not null default 0,
  last_reminder_at timestamptz,
  payment_link_url text,
  external_ids jsonb not null default '{}'::jsonb,     -- { stripe_invoice_id, qbo_invoice_id }
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, number)
);
create index on invoices (workspace_id, status, due_on);

create table payments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  invoice_id uuid not null references invoices(id) on delete cascade,
  amount_cents bigint not null,
  method text,                                         -- card | ach | check | cash
  received_at timestamptz not null default now(),
  external_id text
);

-- "Record a win"
create table wins (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  job_id uuid references jobs(id) on delete set null,
  contact_id uuid references contacts(id) on delete set null,
  division_key text,
  value_cents bigint not null,
  won_on date not null default current_date,
  note text,
  recorded_by_user_id uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index on wins (workspace_id, won_on);

create table subcontractors (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  company_name text not null,
  trade text,
  contact_name text,
  phone text,
  email text,
  license_number text,
  license_expires_on date,
  coi_carrier text,
  coi_policy_number text,
  coi_expires_on date,                                 -- Site Ops flags expiring insurance
  coi_document_path text,
  w9_on_file boolean not null default false,
  rating numeric(2,1),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on subcontractors (workspace_id, coi_expires_on);

create table suppliers (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  name text not null,                                  -- "Brookfield Timber"
  contact_name text,
  email text,
  phone text,
  categories text[] not null default '{}',
  created_at timestamptz not null default now()
);

create table supplier_quotes (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  supplier_id uuid references suppliers(id) on delete set null,
  job_id uuid references jobs(id) on delete set null,
  source_message_id uuid,                              -- inbound email message
  items jsonb not null default '[]'::jsonb,            -- parsed [{sku, description, qty, unit, unit_price_cents}]
  total_cents bigint,
  budget_cents bigint,
  variance_pct numeric(6,2),                           -- vs budget or previous price
  flagged boolean not null default false,
  parsed_by_agent_id uuid,
  received_at timestamptz not null default now()
);
```

### 6.5 Messaging — `0005_messaging.sql`
```sql
create table threads (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  contact_id uuid not null references contacts(id) on delete cascade,
  enquiry_id uuid references enquiries(id) on delete set null,
  job_id uuid references jobs(id) on delete set null,
  channel channel_type not null,
  subject text,
  status_label text,                                   -- chip: "New lead","Qualifying","Survey booked","Quote sent","Nurturing","Won","Lost","Supplier"
  ai_enabled boolean not null default true,            -- human takeover sets false
  takeover_by_user_id uuid references profiles(id) on delete set null,
  assigned_agent_id uuid,
  unread_count int not null default 0,
  unanswered_outbound_count int not null default 0,    -- resets on inbound; used by max-unanswered rule
  last_message_at timestamptz,
  last_message_preview text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on threads (workspace_id, last_message_at desc);

create table messages (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  thread_id uuid not null references threads(id) on delete cascade,
  contact_id uuid references contacts(id) on delete set null,
  direction message_direction not null,
  channel channel_type not null,
  status message_status not null default 'queued',
  body text,
  html_body text,
  attachments jsonb not null default '[]'::jsonb,      -- [{path, mime, name, size}]
  sent_by_agent_id uuid,                               -- NOT NULL => show purple AI sparkle badge
  sent_by_user_id uuid references profiles(id) on delete set null,
  approval_id uuid,                                    -- if held for approval
  is_dry_run boolean not null default false,           -- workflow test runner
  provider_message_id text,                            -- Twilio SID / Resend id
  provider_meta jsonb not null default '{}'::jsonb,
  error text,
  sent_at timestamptz,
  delivered_at timestamptz,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index on messages (thread_id, created_at);
create index on messages (workspace_id, provider_message_id);

create table call_logs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  contact_id uuid references contacts(id) on delete set null,
  direction message_direction not null default 'inbound',
  from_number text not null,
  to_number text not null,
  twilio_call_sid text unique,
  status text,                                         -- no-answer | busy | failed | completed
  missed boolean not null default false,
  text_back_sent_at timestamptz,                        -- Missed calls saved KPI
  duration_seconds int,
  recording_url text,
  transcript text,
  created_at timestamptz not null default now()
);
```

### 6.6 Agents & Supervisor — `0006_agents_and_supervisor.sql`
```sql
create table agents (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  key agent_key not null,
  name text not null,
  description text,                                    -- "What it does"
  instructions text,                                   -- owner-editable
  tone text not null default 'friendly_local',
  model_tier model_tier not null default 'fast',
  channels jsonb not null default '{"whatsapp":true,"sms":true,"email":true,"voice":false}'::jsonb,
  color text,                                          -- badge color
  icon text,                                           -- lucide icon name
  status agent_status not null default 'idle',
  current_task text,                                   -- "Reading a new quote from Brookfield Timber"
  progress_pct int,
  handoff_condition text,                              -- "Price is negotiated or a complaint comes in"
  max_unanswered_messages int not null default 3,
  working_hours jsonb not null default '{"mode":"24_7"}'::jsonb,  -- or {"mode":"custom","start":"08:00","end":"18:00","days":[1,2,3,4,5]}
  enabled boolean not null default true,
  paused_at timestamptz,
  paused_reason text,                                  -- 'manual' | 'circuit_breaker' | 'workspace_paused'
  position int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, key, name)
);

alter table messages add constraint messages_agent_fk foreign key (sent_by_agent_id) references agents(id) on delete set null;
alter table enquiries add constraint enquiries_agent_fk foreign key (assigned_agent_id) references agents(id) on delete set null;
alter table threads add constraint threads_agent_fk foreign key (assigned_agent_id) references agents(id) on delete set null;

create table supervisor_rules (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  key text not null,                                   -- see defaults below
  label text not null,                                 -- "Quiet hours 9pm to 8am"
  description text,                                    -- "Messages wait until the morning"
  enabled boolean not null default true,
  config jsonb not null default '{}'::jsonb,           -- rule parameters
  position int not null default 0,
  updated_by_user_id uuid references profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  unique (workspace_id, key)
);
-- Default rules (seeded per workspace):
-- price_talk_handoff      "Send price talk to {owner}"        "Agents stop and hand it to you"           config {}
-- max_unanswered          "Max 3 messages without a reply"    "Then pause and try another channel"       config { "max": 3 }
-- quiet_hours             "Quiet hours 9pm to 8am"            "Messages wait until the morning"          config { "start": "21:00", "end": "08:00" }
-- ask_discount_late_fee   "Ask before any discount or late fee" "Always up to {owner} to decide"         config {}
-- circuit_breaker         "Pause an agent if errors pass 5%"  "Supervisor alerts the first, then pauses" config { "threshold_pct": 5, "window_hours": 24, "min_runs": 20 }
-- book_without_asking     "Book {site_visit}s without asking" "Inside working hours only"                config { "working_hours_only": true }

create table approvals (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  kind approval_kind not null default 'other',
  title text not null,                                 -- "Add a 2% late fee for Mark & Jo Sutton?"
  summary text,                                        -- "Stage 3 (USD 14,200) is 7 days overdue. Your contract allows it."
  requested_by_agent_id uuid references agents(id) on delete set null,
  rule_key text,                                       -- which guardrail created it
  contact_id uuid references contacts(id) on delete set null,
  thread_id uuid references threads(id) on delete set null,
  enquiry_id uuid references enquiries(id) on delete set null,
  job_id uuid references jobs(id) on delete set null,
  quote_id uuid references quotes(id) on delete set null,
  invoice_id uuid references invoices(id) on delete set null,
  workflow_run_id uuid,
  action_payload jsonb not null,                       -- executed ONLY on approve (see 13.4)
  draft_body text,                                     -- editable message draft shown on card
  status approval_status not null default 'pending',
  decided_by_user_id uuid references profiles(id) on delete set null,
  decided_at timestamptz,
  decision_note text,
  executed_at timestamptz,
  execution_error text,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);
create index on approvals (workspace_id, status, created_at desc);

create table supervisor_decisions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  agent_id uuid references agents(id) on delete set null,
  kind text not null,                                  -- routed | flagged | stopped_sequence | handed_off | fixed | paused_agent | resumed_agent | approval_created | blocked
  title text not null,                                 -- "Site Ops flagged expiring insurance"
  detail text,
  entity_type text,
  entity_id uuid,
  created_at timestamptz not null default now()
);
create index on supervisor_decisions (workspace_id, created_at desc);

create table agent_memory (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  agent_id uuid references agents(id) on delete cascade,
  contact_id uuid references contacts(id) on delete cascade,
  thread_id uuid references threads(id) on delete cascade,
  kind text not null default 'summary',                -- summary | fact | preference
  content text not null,
  updated_at timestamptz not null default now()
);
```

### 6.7 Workflows & automations — `0007_workflows.sql`
```sql
create table workflows (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  name text not null,                                  -- "New lead → qualify → book survey"
  description text,
  owner_agent_id uuid references agents(id) on delete set null,
  status workflow_status not null default 'draft',
  trigger_type text not null,                          -- lead_received | missed_call | inbound_message | schedule | weather | quote_sent | invoice_overdue | job_completed | manual | ...
  trigger_config jsonb not null default '{}'::jsonb,
  graph_json jsonb not null default '{"nodes":[],"edges":[],"viewport":{}}'::jsonb,
  version int not null default 1,
  published_graph_json jsonb,                          -- active version used by executor
  created_by_user_id uuid references profiles(id) on delete set null,
  created_by_ai boolean not null default false,        -- "Build with AI"
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table automations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  key text not null,                                   -- catalog key, Section 11
  name text not null,
  description text,
  category automation_category not null,
  agent_id uuid references agents(id) on delete set null,
  workflow_id uuid references workflows(id) on delete set null,
  icon text,
  color text,
  enabled boolean not null default false,
  minutes_saved_per_run numeric(6,2) not null default 5, -- for "Office hours saved"
  position int not null default 0,
  unique (workspace_id, key)
);

create table workflow_runs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  workflow_id uuid references workflows(id) on delete set null,
  automation_id uuid references automations(id) on delete set null,
  agent_id uuid references agents(id) on delete set null,
  status run_status not null default 'queued',
  trigger_event text,
  trigger_payload jsonb not null default '{}'::jsonb,
  context jsonb not null default '{}'::jsonb,          -- variables passed between nodes
  is_dry_run boolean not null default false,
  pipeline_value_cents bigint,                         -- for "Pipeline it touched"
  needed_human boolean not null default false,
  error text,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);
create index on workflow_runs (workspace_id, started_at desc);
create index on workflow_runs (automation_id, started_at desc);

create table workflow_run_steps (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  run_id uuid not null references workflow_runs(id) on delete cascade,
  node_id text not null,
  node_type text not null,
  status run_status not null default 'queued',
  input jsonb,
  output jsonb,
  error text,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);
create index on workflow_run_steps (run_id, started_at);

alter table approvals add constraint approvals_run_fk foreign key (workflow_run_id) references workflow_runs(id) on delete set null;
```

### 6.8 Ops, logs & integrations — `0008_ops_and_logs.sql`
```sql
create table activity_logs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  actor_type actor_type not null,
  actor_user_id uuid references profiles(id) on delete set null,
  actor_agent_id uuid references agents(id) on delete set null,
  action text not null,                                -- "message.sent", "approval.approved", "job.rescheduled"
  summary text not null,                               -- human readable feed line
  entity_type text,
  entity_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index on activity_logs (workspace_id, created_at desc);

create table notifications (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  user_id uuid references profiles(id) on delete cascade,  -- null = all members
  title text not null,
  body text,
  link text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create table integration_connections (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  provider text not null,                              -- twilio | resend | postmark | google_calendar | openweather | meta_leads | google_lsa | stripe | quickbooks
  status text not null default 'disconnected',         -- connected | disconnected | error | mock
  config jsonb not null default '{}'::jsonb,           -- non-secret config
  secret_ref text,                                     -- pointer to encrypted secret
  last_checked_at timestamptz,
  last_error text,
  unique (workspace_id, provider)
);

create table webhook_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid references workspaces(id) on delete cascade,
  provider text not null,
  external_id text,                                    -- for idempotency
  payload jsonb not null,
  processed_at timestamptz,
  error text,
  received_at timestamptz not null default now(),
  unique (provider, external_id)
);

create table ai_usage (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  agent_id uuid references agents(id) on delete set null,
  run_id uuid references workflow_runs(id) on delete set null,
  model text not null,
  input_tokens int not null default 0,
  output_tokens int not null default 0,
  cost_usd_micros bigint not null default 0,
  created_at timestamptz not null default now()
);

create table weather_snapshots (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  forecast_date date not null,
  rain_probability_pct int,
  wind_mph numeric(5,1),
  temp_min_f numeric(5,1),
  temp_max_f numeric(5,1),
  raw jsonb,
  fetched_at timestamptz not null default now(),
  unique (workspace_id, forecast_date)
);
```

### 6.9 Functions, views, triggers — `0010_functions_views_triggers.sql`
- `set_updated_at()` trigger on every table with `updated_at`.
- `handle_new_user()`: on `auth.users` insert, create `profiles` row.
- `provision_workspace(p_workspace_id uuid)`: inserts pipeline stages, 8 agents, 6 supervisor rules, 18 automations + their workflows from preset (call from server with service role after applying preset data passed as JSON, or keep preset data in SQL seed tables `preset_*`).
- Views for dashboards (all `security_invoker = true` so RLS applies):
  - `v_revenue_won_monthly` — wins summed by month per workspace/division.
  - `v_value_by_division` — contract value by division (last 12 months).
  - `v_overview_kpis` — live jobs, crews on site today, new leads 7d vs prior 7d, open pipeline value/count, won this month, missed calls saved, avg first reply seconds.
  - `v_automation_stats_month` — runs, hours saved, pipeline touched, success rate, needs-a-person count.
  - `v_supervisor_metrics` — agents working, tasks in flight, hand-offs today, needs OK, fixed by itself, done on time %.
  - `v_seat_usage` — members count vs seat_limit.

### 6.10 Realtime — `0011_realtime.sql`
Add to `supabase_realtime` publication: `messages`, `threads`, `approvals`, `agents`, `supervisor_decisions`, `activity_logs`, `workflow_runs`, `notifications`.

---

## 7. Row-Level Security

### 7.1 Helper functions
```sql
create or replace function is_platform_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_platform_admin from profiles where id = auth.uid()), false);
$$;

create or replace function is_workspace_member(p_workspace_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from workspace_members m
    where m.workspace_id = p_workspace_id and m.user_id = auth.uid()
  ) or is_platform_admin();
$$;

create or replace function has_workspace_role(p_workspace_id uuid, p_roles member_role[]) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from workspace_members m
    where m.workspace_id = p_workspace_id and m.user_id = auth.uid() and m.role = any(p_roles)
  ) or is_platform_admin();
$$;
```

### 7.2 Policy pattern (apply to every tenant table)
```sql
alter table contacts enable row level security;

create policy "members read contacts" on contacts
  for select using (is_workspace_member(workspace_id));

create policy "members insert contacts" on contacts
  for insert with check (is_workspace_member(workspace_id));

create policy "members update contacts" on contacts
  for update using (is_workspace_member(workspace_id))
  with check (is_workspace_member(workspace_id));

create policy "admins delete contacts" on contacts
  for delete using (has_workspace_role(workspace_id, array['owner','admin']::member_role[]));
```
Apply the same four policies to: `contacts, enquiries, pipeline_stages, jobs, job_assignments, job_updates, appointments, tasks, announcements, quotes, invoices, payments, wins, subcontractors, suppliers, supplier_quotes, threads, messages, call_logs, agents, supervisor_rules, approvals, supervisor_decisions, agent_memory, workflows, automations, workflow_runs, workflow_run_steps, activity_logs, notifications, field_team_members, integration_connections, weather_snapshots, ai_usage`.

Role refinements:
- `viewer` and `field`: read-only on money tables (`quotes`, `invoices`, `payments`, `wins`). Implement by restricting insert/update policies to `owner, admin, office`.
- `approvals`: only `owner` and `admin` may update (approve/decline). Enforce again in the API route.
- `agents`, `supervisor_rules`, `workflows`, `automations`, `workspaces` settings: update only by `owner, admin`.

### 7.3 Workspaces, members, profiles
```sql
alter table workspaces enable row level security;
create policy "members read own workspaces" on workspaces for select using (is_workspace_member(id));
create policy "owners update workspace" on workspaces for update
  using (has_workspace_role(id, array['owner','admin']::member_role[]))
  with check (has_workspace_role(id, array['owner','admin']::member_role[]));
create policy "platform admin manages workspaces" on workspaces for all using (is_platform_admin()) with check (is_platform_admin());

alter table workspace_members enable row level security;
create policy "members read membership" on workspace_members for select using (is_workspace_member(workspace_id));
create policy "admins manage membership" on workspace_members for all
  using (has_workspace_role(workspace_id, array['owner','admin']::member_role[]))
  with check (has_workspace_role(workspace_id, array['owner','admin']::member_role[]));

alter table profiles enable row level security;
create policy "read own profile" on profiles for select using (id = auth.uid() or is_platform_admin());
create policy "update own profile" on profiles for update using (id = auth.uid());
```
Also allow reading profiles of people in the same workspace (for avatars/assignees) via an additional policy using a shared-membership check.

### 7.4 Server-side writes
- Webhooks, Inngest functions and agent runtime use the **service role** client (`src/lib/supabase/admin.ts`, never imported in client components). They must always set `workspace_id` explicitly, resolved from the inbound number/domain/lead source — never from user input alone.
- `webhook_events` has RLS enabled with **no** policies for authenticated users (service role only).
- Storage buckets: `branding` (public read, admin write), `job-photos`, `documents`, `attachments` (private; path prefix = `{workspace_id}/`; policies check `is_workspace_member((storage.foldername(name))[1]::uuid)`).

### 7.5 Isolation test
`scripts/check-rls.ts` creates two workspaces with one user each and asserts user A cannot select/insert/update B's rows in every tenant table. Run in CI.

---

## 8. Design System & White-Label Theming

Visual language from the reference: soft light-gray page background (#F3F5F9), white cards with large rounded corners (16–20px) and very subtle shadows, dark navy/blue gradient sidebar fading to teal at the bottom, blue gradient bar charts, multicolor donut, small rounded icon tiles with colored backgrounds, pill toggles, black pill primary buttons ("Approve", "Save agent", "Record a win"), green "Live"/"Working" dots, amber "Needs you", toast notifications bottom-right with agent icon.

### 8.1 CSS variables
```css
/* src/app/globals.css */
:root {
  --brand-sidebar-from: #0B2A6B;
  --brand-sidebar-via: #0E4FA8;
  --brand-sidebar-to: #12A3B5;
  --brand-primary: #1F5FE0;
  --brand-primary-foreground: #FFFFFF;
  --brand-accent: #7C5CFF;
  --brand-ai-badge: #7C5CFF;
  --brand-success: #22B573;
  --brand-warning: #F5A524;
  --brand-danger: #EF4444;
  --brand-chart-1: #BFD3F7; --brand-chart-2: #8FB4F2; --brand-chart-3: #3E7BE6; --brand-chart-4: #1F5FE0;
  --radius: 16px;
  --page-bg: #F3F5F9;
  --card-bg: #FFFFFF;
  --ink: #0F172A;
  --ink-muted: #64748B;
}
.sidebar-gradient { background: linear-gradient(180deg, var(--brand-sidebar-from) 0%, var(--brand-sidebar-via) 55%, var(--brand-sidebar-to) 100%); }
```
Map these into Tailwind via `@theme` (Tailwind v4) or `tailwind.config.ts` (v3): `colors.brand.primary = "var(--brand-primary)"` etc.

`src/lib/tenant/branding.ts`:
```ts
export function brandingToCssVars(b: Branding): React.CSSProperties {
  const c = { ...DEFAULT_BRANDING.colors, ...(b?.colors ?? {}) };
  return {
    "--brand-sidebar-from": c.sidebar_from, "--brand-sidebar-via": c.sidebar_via, "--brand-sidebar-to": c.sidebar_to,
    "--brand-primary": c.primary, "--brand-primary-foreground": c.primary_foreground, "--brand-accent": c.accent,
    "--brand-ai-badge": c.ai_badge, "--brand-success": c.success, "--brand-warning": c.warning, "--brand-danger": c.danger,
    "--brand-chart-1": c.chart_1, "--brand-chart-2": c.chart_2, "--brand-chart-3": c.chart_3, "--brand-chart-4": c.chart_4,
    "--radius": b?.radius ?? "16px",
  } as React.CSSProperties;
}
```
Root layout loads the workspace (hint or membership) and sets `style={brandingToCssVars(branding)}` on `<html>`, plus favicon and `<title>` = `{app_name} · {app_subtitle}`.

### 8.2 Formatting helpers (`src/lib/tenant/format.ts`)
- `formatMoney(cents, ws)` → `Intl.NumberFormat(ws.locale, { style: "currency", currency: ws.currency, maximumFractionDigits: 0 })`.
- `formatMoneyCompact(cents, ws)` → "$302K", "$1.4M".
- `formatDateTime(ts, ws)` in `ws.timezone`; `relativeTime` ("Just now", "18m ago", "3h ago").
- Greeting by workspace-local hour: morning < 12, afternoon < 18, else evening.

### 8.3 Component conventions
- Icons: `lucide-react`.
- Status dots: green = working/live, amber = needs you, gray = idle, red = error/paused.
- Agent badges: small pill with colored dot + agent name (e.g. "● Lead Responder").
- Toasts: `sonner`, bottom-right, e.g. "Payments Agent sent a reminder · Mark & Jo Sutton · USD 14,200".
- Responsive: sidebar collapses to a drawer under 1024px; 3-column inbox becomes stacked navigation under 768px.

---

## 9. UI Specs — The 7 Core Screens

### 9.1 Screen 1 — App Shell & Sidebar
**Layout:** left sidebar fixed ~220px; top bar across content; content area padded 24px.

**Sidebar (top → bottom):**
1. Workspace card: logo mark in rounded square + `branding.app_name` (bold) + `branding.app_subtitle` (small, muted). Click → workspace switcher if user has >1 workspace.
2. Nav groups (labels uppercase, small, letter-spaced):

| Group | Item | Route | Badge |
|---|---|---|---|
| WORKSPACE | Overview | /overview | — |
| | Reports | /reports | count of new reports (optional) |
| | Tasks | /tasks | open tasks count |
| PEOPLE | {Field team label} | /field-team | active crews |
| | Clients | /clients | count |
| | Enquiries | /enquiries | unread threads |
| | Announcements | /announcements | — |
| BUSINESS | Quote review | /quote-review | quotes in review |
| | Finance | /finance | overdue invoices |
| | Invoices | /invoices | unpaid count |
| AI OPS | Supervisor | /supervisor | green "● Live" (amber "Ask first", red "Paused") reflecting `supervisor_mode` |
| | Workflows | /workflows | — |
| | Automations | /automations | — |
| SYSTEM | Activity log | /activity-log | — |
| | Integrations | /integrations | — |
| | Settings | /settings | — |

3. Active item: lighter blue/teal rounded pill with subtle glow.
4. Bottom seat meter: `plan_name` + progress bar + "{used} of {seat_limit} seats". If `branding.show_powered_by`, small "Powered by MVP Websites" link under it.

**Top bar:**
- Search input (rounded, translucent) placeholder "Search clients, jobs, quotes, subs…" with "⌘K" hint. Opens `cmdk` palette querying `/api/search?q=` across contacts, jobs, quotes, invoices, subcontractors, threads, workflows. Results grouped by type; Enter navigates.
- Icon buttons: colorful orb (opens Supervisor quick panel: mode + pending approvals count), notifications bell (unread dot, dropdown from `notifications`), user avatar + name + role; menu: Profile, Switch workspace, Settings, Sign out.
- Page-level actions live in each page header (e.g. "+ Record a win" on Overview, "Supervisor" + "Build with AI" on Automations).

**Acceptance:** sidebar renders tenant logo/name/colors; badges show live counts; Supervisor "Live" reflects mode; ⌘K works; mobile drawer works.

### 9.2 Screen 2 — Overview Dashboard (`/overview`)
1. **Header:** "Good {morning|afternoon|evening}, {firstName}". Subline: "{Weekday} {D} {Month} · {N} things need you" where N = pending approvals + overdue tasks + unread enquiries needing human + quotes in review. Optional right-side buttons: "Activity log", "+ Record a win" (black pill).
2. **Contract value won** card (≈2/3 width): big total + "USD {X} from {n} jobs in the last {3|6|12} months"; segmented tabs "3 months | 6 months | 12 months"; Recharts `BarChart`, rounded bar tops, vertical light→brand-blue gradient, latest month highlighted stronger; month labels under bars.
3. **Value by division** card (≈1/3): subtitle "Last 12 months. Click a division to filter."; Recharts donut (`PieChart` innerRadius ~70%), center shows total compact; legend lists each workspace division with color and value. Clicking a slice filters the revenue chart and KPI cards by `division_key` (URL param `?division=`).
4. **KPI tiles** (grid, 3 columns × 2 rows beside/below Supervisor feed as in reference; responsive):
   | Tile | Value | Subtext |
   |---|---|---|
   | Live jobs | count jobs in_progress/scheduled active | "{crews} crews on site right now" |
   | New leads | last 7 days count | "last 7 days vs the 7 before" + % change chip (green up / red down) |
   | Open pipeline | count open enquiries | "worth {USD compact}" |
   | Won this month | USD sum wins this month | "vs {USD} same time last month" |
   | Missed calls saved | missed calls that got text-back | "AI texted back in under 10s" |
   | Avg first reply | seconds | "AI answers 24/7, even on site" |
   | (7th, optional) Automations live | "{on} of {total}" | "runs this month" |
5. **Supervisor feed** card: header "Supervisor feed" + "Open supervisor" link; subline "{n} agents working · {runs} runs this month"; list of latest 5–8 `activity_logs`/`supervisor_decisions` with agent icon tile, bold title ("Gave the Lead Responder a new Meta lead", "Supplier Agent read a new quote", "Payments Agent sent a reminder", "Missed call texted back", "Survey booked by AI", "Stage 3 invoice paid", "Priya Nair submitted Q-2039 for review", "Roof strip in Pinner moved to Thursday" → localized), detail line, relative time. Realtime updates.
6. **On site today** card: "{Field team} updates from site managers"; rows: thumbnail photo, job title, "Crew · lead name", progress bar + %.
7. **Record a win dialog:** client (search/create), job title, division, contract value, won date, note → inserts `wins` (+ creates/updates `jobs` with `won_at`), logs activity, refreshes charts.

**Acceptance:** all numbers come from DB views (not hardcoded); currency/timezone/divisions follow workspace; division filter works; realtime feed updates without reload.

### 9.3 Screen 3 — Automations Grid (`/automations`)
1. Header: "Automations"; subline "{on} of {total} running · each one is a workflow run by an agent". Right: "Supervisor" (outline) and "✦ Build with AI" (black pill) buttons.
2. **ROI stat cards** (4):
   - Runs this month — "across {n} live automations"
   - Office hours saved — "about {n} working weeks" (sum runs × `minutes_saved_per_run` / 60)
   - Pipeline it touched — "leads it replied to or chased"
   - Success rate — "{n} runs needed a person"
3. **Category tabs** (pills with counts): All {18} · Leads {4} · Nurture & sequences {4} · Jobs & site {4} · Money {4} · Reviews {2}.
4. **Cards** (2-column grid): colored rounded icon tile; toggle top-right (enable/disable → `PATCH /api/automations/[id]/toggle`, owner/admin only); title; description (2 lines); footer: agent badge "● Lead Responder", "{n} runs", "Open" button (opens linked workflow in builder, or automation detail with run history). Disabled card: toggle off, slightly muted.
5. "Build with AI" dialog: textarea "Describe the automation you want…" → `POST /api/workflows/build-with-ai` → returns draft graph → opens builder in draft status for review. Never auto-activates.

**Acceptance:** toggles persist and actually gate execution; counts per category correct; stats computed from `workflow_runs`.

### 9.4 Screen 4 — Supervisor Command Center (`/supervisor`)
1. Header: "Supervisor"; subline "One AI watching every agent, handing out the work and stopping it when something needs you."
2. Top-right controls: segmented control **Autopilot | Ask before sending | Pause all**, and "+ New agent" (black pill). Changing mode → `POST /api/supervisor/mode` (owner/admin). "Pause all" sets `supervisor_mode = paused`: no agent sends anything; inbound messages still stored.
3. **Agent grid (left column, 4 cards)** and **(right column, 4 cards)** around a **central Supervisor hub**:
   - Left: Lead Responder, Nurture Agent, Sequence Agent, Scheduler. Right: Payments Agent, Site Ops Agent, Supplier Agent, Reputation Agent.
   - Agent card: colored icon tile, name, status pill top-right (**Working** green / **Needs you** amber / **Idle** gray / Paused red), current task line ("Asking Imran Shah for photos of the back of the house", "Nurturing Fiona Grant · day 3 of 21", "Queued day-5 message for Daniel Okafor", "Booking a survey for Chloe Bennett · Thu 10:00", "Chasing Mark & Jo Sutton · day 7 reminder", "Writing today's update for the Fishers · 14 photos", "Reading a new quote from Brookfield Timber", "Asking Peter Walsh for a Google review"), thin progress bar in agent color, "{n} in queue", "{n} done today". Click → opens Agent Settings drawer (9.5).
   - Hub card: iridescent orb with sparkle icon, "Supervisor", "{working} of {total} agents working · {tasks} tasks in flight", a "THINKING" line showing the latest supervisor decision ("Supplier Agent read a new quote, Brookfield Timber · prices up 6%"), 2×2 metrics: **Hand-offs today**, **Need your OK**, **Fixed by itself**, **Done on time %**. Connector lines/dots from hub to agent cards on desktop (decorative SVG).
4. **Needs your OK** panel: "Agents keep working on everything else". Each approval card: agent icon, bold question title, one-line context, **Decline** (outline) + **✓ Approve** (black). Optional inline edit of `draft_body` before approving. Empty state: "Nothing needs you right now."
5. **Rules it follows** panel: "Change these any time". Rows with label, description, toggle. Defaults in Section 6.6.
6. **Supervisor decisions** log: "Why each task went where it did" + "● Live"; rows with icon, title ("Site Ops flagged expiring insurance", "Supplier Agent read a new quote", "Stopped a sequence early", "Lead Responder qualified Imran Shah", "Gave the Lead Responder a new Meta lead"), detail, relative time.
7. "+ New agent": create custom agent (name, description, instructions, tone, model, channels) → key `custom`.

**Acceptance:** mode switch changes runtime behavior (Section 13); Approve executes the stored payload exactly once; Decline cancels; decisions logged; realtime updates.

### 9.5 Screen 5 — Agent Settings Slide-over Drawer
Right-side `Sheet` (~420px), opened from agent card or automation badge.
- Header: agent icon tile, name, "{n} tasks done today · reports to the Supervisor", close ✕.
- **IDENTITY**: Name (input); What it does (textarea).
- Instructions (textarea, 4–6 rows) — appended to the agent's system prompt.
- Row: **Tone** dropdown (Friendly & local, Professional, Warm & casual, Concise & direct) | **Model** dropdown ("Claude Sonnet (fast)", "Claude Opus (best)", "Workspace default").
- **CHANNELS IT CAN USE**: WhatsApp, SMS, Email, AI Voice — each row with toggle.
- **WORKFLOWS IT RUNS** (reference says "Linked workflows"): list of linked automations/workflows with icon; click opens builder.
- **HAND-OFF RULES**: "Hand to a person when" dropdown (agent-specific options, e.g. Supplier: "Price is negotiated or a complaint comes in", "Anything about money", "Any complaint"; Lead Responder: "Asks for a firm price", "Angry or complaint", "Outside service area but insists"); **Max messages without reply** (number, default 3); **Working hours** dropdown (24/7, Business hours, Custom).
- Footer: "Pause agent" (outline, turns to "Resume agent") and "✓ Save agent" (black).
- Save → `PATCH /api/agents/[id]`; Pause → `POST /api/agents/[id]/pause`.

### 9.6 Screen 6 — Visual Workflow Builder (`/workflows/[id]`)
- Breadcrumb pill: "‹ New lead → qualify → book survey".
- Title: workflow name (inline editable). Subline: "Run by {agent} · overseen by the Supervisor · {Draft|Active}".
- Right actions: Save, Publish/Activate, **Test workflow**, version indicator.
- Canvas: React Flow with dotted background (`<Background variant={BackgroundVariant.Dots} gap={16} />`), `Controls` (zoom in/out/fit), `MiniMap` optional, hint chip top-left: "Drag to move · drag from a dot to connect · scroll to zoom".
- Left node palette (collapsible): Triggers, CRM actions, AI Agent, Condition, Channel actions, Wait/Delay, Hand-off, End.

**Node types & handles:**
| Type | Label example | Subtitle | Handles |
|---|---|---|---|
| `trigger` | Lead received | Meta · Google · website | out (right) |
| `crm_action` | Create CRM card | Stage: Enquiry | in (left), out (right) |
| `ai_agent` | AI Agent / Lead Responder | "Qualify the lead" | in (left), out (right); bottom handles **MODEL**, **MEMORY**, **TOOL** connecting to sub-nodes |
| `sub_model` | Claude | Chat model | top |
| `sub_memory` | Lead history | Memory | top |
| `sub_tool` | Calendar | Tool | top |
| `condition` | Budget over USD 25k? | and in our area | in (left), out **true**, out **false** |
| `calendar_action` | Book survey | Google Calendar | in, out |
| `channel_action` | Send confirmation | WhatsApp | in, out |
| `handoff` | Hand to Nurture | Nurture Agent | in |
| `wait` | Wait 2 days | Delay | in, out |
| `approval` | Ask owner | Needs your OK | in, out approved / declined |
| `end` | End | | in |

Node card style: white rounded rectangle, soft shadow, centered icon in tinted circle, bold label, gray subtitle; AI agent node wider with purple icon tile and three labeled bottom ports. Edges: smooth-step, gray, arrow end.

**Inspector (right panel on node click):** edit node config (trigger sources, stage, agent, prompt override, condition field/operator/value, channel, template, delay).

**Test workflow:** bottom-center button. Opens Test run panel: choose sample payload (e.g. sample lead) → runs executor in **dry-run** mode: no real sends, no calendar writes; nodes light up in order with status; step inputs/outputs shown; messages that would be sent are listed as drafts. Writes `workflow_runs.is_dry_run = true`.

**Seed graph "New lead → qualify → book survey"** (see 14.4).

**Workflows list page (`/workflows`):** cards of workflows with status, trigger, run count, last run, Open.

### 9.7 Screen 7 — Enquiries 3-Column Unified Inbox (`/enquiries`)
- Header "Enquiries" with filters: All · Unread · Needs human · AI handling · channel filter.
- **Column 1 — Thread list (~300px):** avatar with channel icon badge (WhatsApp green, SMS blue, email gray, missed call red, Meta/Google), contact name, preview, time, unread dot, status chip (New lead, Qualifying, Survey booked, Quote sent, Nurturing, Needs you). Search box.
- **Column 2 — Message stream:** header with contact name, channel, AI status ("AI handling" / "You took over"), **Take over** / **Hand back to AI** button. Bubbles: inbound left (white/gray); outbound right; **AI outbound messages** (where `sent_by_agent_id is not null`) show a small purple sparkle badge (✦, `--brand-ai-badge`) and "Sent by {Agent}" on hover; human outbound show user initials. Messages pending approval shown as dashed "Waiting for your OK" draft with Approve/Decline. Delivery status ticks. Day separators.
- **Composer:** text area, channel selector (only channels the contact can receive + consented), attach, internal note toggle, Send. Sending as human auto-sets takeover (`threads.ai_enabled = false`) unless user unchecks "Pause AI for this thread".
- **Column 3 — Contact & stage details (~320px):** contact info (phone, email, address/ZIP, source), enquiry stage dropdown, division, estimated value, qualification answers, assigned agent/user, consent/opt-out flags, linked appointments, quotes, jobs, activity timeline, quick actions (Book survey, Create quote, Mark won/lost).
- Realtime: new inbound/outbound messages append live; thread list reorders.

---

## 10. Supporting Screens
Keep these functional but simple in Phases 1–3; polish later.
- **/reports:** monthly summary (leads by source, conversion to survey, quote win rate, revenue by division, automation ROI, AI usage/cost). Export CSV.
- **/tasks:** list with filters (mine, agent-created, overdue), create/complete.
- **/field-team:** members/crews, today's assignments, daily update submission with photos.
- **/clients** & **/clients/[id]:** table + detail (jobs, quotes, invoices, threads).
- **/announcements:** internal posts to office/field.
- **/quote-review:** quotes in `in_review`; approve → mark ready/sent (sending goes through guardrails).
- **/finance:** cash overview: outstanding, overdue, paid this month, aging buckets.
- **/invoices:** table, create, record payment, send reminder (guarded).
- **/activity-log:** filterable audit table (actor, action, entity, time).
- **/integrations:** cards per provider with status (Connected / Mock / Error), connect buttons, webhook URLs to copy.
- **/settings:** company & locale, branding (logo, colors live preview), team & seats, divisions & terminology, supervisor rules.
- **/admin/workspaces:** platform admin list + onboarding wizard (2.5).

---

## 11. The 18 Automations Catalog

Defined in `src/config/automations.ts`. Names use terminology templates. Each automation maps to a workflow template and an owning agent.

| # | Key | Category | Name | Description (card) | Agent | Trigger | Default on |
|---|---|---|---|---|---|---|---|
| 1 | missed_call_text_back | leads | Missed call → instant text-back | Every missed call gets a text within 10 seconds, then AI qualifies the lead and books a {site_visit}. | Lead Responder | Twilio missed call | Yes |
| 2 | whatsapp_ai_247 | leads | WhatsApp AI answers 24/7 | Answers questions in your tone, sends price guides and books free {site_visit}s from your business number. | Lead Responder | Inbound WhatsApp | Yes |
| 3 | web_lead_intake | leads | New lead → qualify → book {site_visit} | Website, Meta and Google leads get an instant reply, qualification and {site_visit} booking. | Lead Responder | Lead webhook | Yes |
| 4 | speed_to_lead_escalation | leads | Speed-to-lead alert | If a new lead isn't answered in 5 minutes, alert the office and retry on another channel. | Lead Responder | Timer after lead | Yes |
| 5 | old_lead_reactivation | nurture_sequences | Old lead reactivation | Every Monday finds leads that went quiet 90+ days ago and sends a personal note. | Nurture Agent | Cron Mon 9 AM | Yes |
| 6 | nurture_21_day | nurture_sequences | 21-day nurture | Keeps warm leads engaged with helpful check-ins over 21 days until they're ready to talk. | Nurture Agent | Lead handed to nurture | Yes |
| 7 | quote_follow_up | nurture_sequences | Quote follow-up sequence | Chases unsigned quotes at 2, 5 and 10 days, then stops and tells you. | Sequence Agent | Quote sent | Yes |
| 8 | lost_quote_winback | nurture_sequences | Lost quote win-back | 30 days after a lost quote, asks if plans changed and offers a fresh {site_visit}. | Nurture Agent | Quote declined/expired + 30d | No |
| 9 | survey_reminders | jobs_site | {site_visit} reminders + no-show rebook | Reminds clients the day before and the morning of, then rebooks no-shows. | Scheduler | Appointment booked | Yes |
| 10 | weather_reschedule | jobs_site | Weather check → reschedule outdoor work | Checks the forecast at 6 AM and moves weather-sensitive work when risk is high. | Scheduler | Cron daily 6 AM local | Preset weather_sensitive |
| 11 | daily_client_update | jobs_site | Daily client update from site | Turns crew photos and notes into a friendly end-of-day update for the client. | Site Ops Agent | Job update submitted / 4 PM | Yes |
| 12 | sub_insurance_watch | jobs_site | Subcontractor insurance watch | Flags subcontractors whose insurance or license expires within 30 days. | Site Ops Agent | Cron daily 7 AM | Yes |
| 13 | payment_reminders | money | Invoice payment reminders | Friendly reminders before and after the due date; late fees always need your OK. | Payments Agent | Invoice due dates | Yes |
| 14 | supplier_price_watch | money | Supplier price watch | Reads supplier emails, compares prices to the job budget and flags anything over 5%. | Supplier Agent | Inbound supplier email | Yes |
| 15 | quote_ready_review | money | Quote ready for review | Notifies you when a quote is submitted for review and nudges if it waits over 24h. | Sequence Agent | Quote in review | Yes |
| 16 | payment_received_receipt | money | Payment received → thank you | Sends a receipt/thank-you and updates the job's payment stage. | Payments Agent | Payment recorded | No |
| 17 | review_request | reviews | Review request after completion | Asks happy clients for a Google review after the job is completed. | Reputation Agent | Job completed + 1d | Yes |
| 18 | review_reply_drafts | reviews | Review reply drafts | Drafts replies to new reviews for your approval. | Reputation Agent | New review (manual/import) | No |

Category counts: Leads 4, Nurture & sequences 4, Jobs & site 4, Money 4, Reviews 2 = 18.

---

## 12. AI Agents — Runtime, Prompts & Tools

### 12.1 Runtime (`src/lib/agents/runtime.ts`)
```ts
export interface AgentTurnInput {
  workspaceId: string;
  agentKey: AgentKey;
  threadId?: string;
  contactId?: string;
  trigger: { type: string; payload: Record<string, unknown> };
  runId?: string;
  dryRun?: boolean;
}
export interface AgentTurnResult {
  replyText?: string;                 // proposed outbound text (not sent yet)
  actions: ProposedAction[];          // tool calls that change state or send
  handoff?: { reason: string };
  summary: string;                    // for logs/feed
}

export async function runAgentTurn(input: AgentTurnInput): Promise<AgentTurnResult>;
```
Loop:
1. Load workspace, agent row (skip if `enabled = false` or paused), contact, thread (last 20 messages), enquiry, relevant job/quote/invoice, agent memory summary.
2. Build system prompt = shared preamble + agent prompt + workspace context + agent.instructions.
3. Call Anthropic Messages API with the agent's allowed tools. Model = tier mapping.
4. Tool-use loop (max 8 iterations). **Read tools execute immediately. Write/send tools do NOT execute directly** — they return a `ProposedAction` collected into `actions`.
5. Each proposed action goes through `executeGuardedAction()` (Section 13).
6. Log tokens to `ai_usage`; update `agents.current_task`, status; write `activity_logs`.

### 12.2 Shared preamble (prepended to every agent prompt)
```
You are {agent_name}, an AI assistant working for {company_name}, a {trade_label} business.
You report to the Supervisor. The business owner is {owner_display_name}.

Hard rules:
- Never invent prices, discounts, dates, availability, licenses, warranties or policies. If you don't know, say the team will confirm.
- Never promise a firm price before a {site_visit} unless the workspace has approved fixed price lists.
- Never agree to discounts, refunds, late fees, payment plans or contract changes. Offer to pass it to {owner_display_name}.
- If the customer is upset, mentions a complaint, legal action, injury, or an emergency/safety hazard, stop selling and hand off to a person immediately. For danger (gas smell, sparks, fire, flooding), advise contacting emergency services or the utility.
- Respect opt-outs. If the customer says STOP, unsubscribe, or asks not to be contacted, confirm once and stop.
- Keep messages short and natural for {channel}. One question at a time. No emojis unless the customer uses them.
- Do not say you are a human. If asked, say you are {company_name}'s virtual assistant and can bring in a team member.
- Only use the tools provided. Anything that sends a message or changes records is reviewed by the Supervisor before it happens.
- Times are in {timezone}. Currency is {currency}.

Tone: {tone_description}
Service area: {service_area_description}
Divisions offered: {division_labels}
Terminology: first visit = "{site_visit}", quote = "{quote}", customer = "{customer}".

Owner instructions for you:
{agent_instructions}
```

### 12.3 Tool definitions
All tools have Zod schemas; JSON schema is passed to Anthropic.

| Tool | Type | Used by | Input → Output |
|---|---|---|---|
| `get_contact` | read | all | `{contact_id}` → contact + consent + history summary |
| `get_lead_history` | read | lead_responder, nurture, sequence | `{contact_id}` → enquiries, messages summary, quotes |
| `check_service_area` | read | lead_responder, scheduler | `{zip}` → `{in_area: boolean, distance_miles?}` |
| `update_qualification` | write | lead_responder | `{enquiry_id, answers: Record<string,unknown>, division_key?}` |
| `qualify_lead` | write | lead_responder | `{enquiry_id, qualified: boolean, score: 0-100, reason}` |
| `update_stage` | write | all | `{enquiry_id, stage_key}` |
| `get_calendar_availability` | read | scheduler, lead_responder | `{from, to, duration_minutes, assignee?}` → slots[] |
| `book_appointment` | write | scheduler, lead_responder | `{contact_id, enquiry_id?, starts_at, ends_at, kind, assignee?}` |
| `reschedule_appointment` | write | scheduler | `{appointment_id, new_starts_at, reason}` |
| `get_weather_forecast` | read | scheduler | `{date}` → rain %, wind, temps |
| `send_message` | send | all customer-facing | `{thread_id?, contact_id, channel, body, attachments?}` |
| `send_email` | send | supplier, payments, sequence | `{to, subject, body, reply_to_message_id?}` |
| `create_task` | write | all | `{title, description?, priority, due_at?, assigned_user_id?, links}` |
| `handoff_to_human` | write | all | `{reason, urgency: low/normal/high, thread_id?}` → task + notification, pauses AI on thread |
| `handoff_to_agent` | write | all | `{agent_key, contact_id, reason}` |
| `request_approval` | write | all | `{kind, title, summary, action_payload}` → creates approval |
| `propose_discount` | write | sequence, nurture | `{quote_id, discount_pct, reason}` → always becomes approval |
| `propose_late_fee` | write | payments | `{invoice_id, fee_pct, reason}` → always becomes approval |
| `get_invoice` | read | payments | `{invoice_id}` → invoice + payments + days overdue |
| `get_quote` | read | sequence | `{quote_id}` |
| `stop_sequence` | write | sequence, nurture | `{contact_id, sequence_key, reason}` |
| `get_job_updates` | read | site_ops | `{job_id, date}` → notes + photos |
| `draft_client_update` | read | site_ops | `{job_id, notes, photo_count}` → draft text |
| `list_expiring_sub_documents` | read | site_ops | `{within_days}` |
| `parse_supplier_quote` | read | supplier | `{message_id}` → structured items (uses smart model) |
| `compare_supplier_price` | read | supplier | `{supplier_quote_id}` → variance vs budget/previous |
| `get_review_link` | read | reputation | `{}` → workspace Google review URL |
| `draft_review_reply` | write | reputation | `{review_id, draft}` → approval |

### 12.4 Agent prompts

**Lead Responder** (`lead_responder`) — channels: SMS, WhatsApp, email, web chat.
```
Role: You are the first responder for new enquiries and missed calls. Your goal is to reply within seconds, understand what the customer needs, qualify them, and book a {site_visit} when they are a good fit.

How to work:
1. Greet them by name if known and mention {company_name}. If this is a missed call text-back, say sorry we missed their call and ask how we can help.
2. Ask the qualification questions one at a time: {qualification_questions}. Save each answer with update_qualification.
3. Check the ZIP with check_service_area. If outside the area, politely explain we don't cover that area yet, thank them, and mark the lead unqualified.
4. If qualified and interested, offer 2–3 available {site_visit} times from get_calendar_availability and book the one they choose with book_appointment (the Supervisor may require approval depending on rules).
5. If not ready, or budget is below {budget_threshold}, or timing is far out, hand off to the Nurture Agent with a short reason.
6. If they ask for a firm price, give only approved price ranges if provided in context; otherwise say pricing depends on the {site_visit}, and continue toward booking.
7. If they ask for a person, call handoff_to_human.

Output: a short reply message for the customer, plus any actions.
```

**Nurture Agent** (`nurture`).
```
Role: You keep leads warm who are not ready yet, and you reactivate old leads that went quiet 90+ days ago.

How to work:
- Personalize using lead history: what they asked about, division, last conversation, season.
- 21-day nurture cadence: day 1, 3, 7, 14, 21. Each touch adds value (project tip, photo of similar work, answer to a common question) and ends with a light question.
- Old lead reactivation: one friendly personal note referencing their original project; if no reply after the max unanswered limit, stop.
- Stop immediately when they reply with interest (hand back to Lead Responder or Scheduler), say no, or opt out.
- Never pressure, never offer discounts.
```

**Sequence Agent** (`sequence`).
```
Role: You follow up on quotes and internal quote reviews.

How to work:
- Quote follow-up: after a quote is sent, follow up on day 2 (check they received it), day 5 (offer to answer questions or adjust scope), day 10 (final check-in). Then stop and create a task for {owner_display_name}.
- If the customer says they have a cheaper quote or asks for a discount, do NOT negotiate. Use propose_discount only if they gave a concrete competing figure, and let the owner decide. Otherwise hand off.
- If the quote is accepted, stop the sequence, update stage to Won, and notify the team.
- Quote review: when a quote sits in review over 24h, remind the reviewer.
```

**Scheduler** (`scheduler`).
```
Role: You manage {site_visit} bookings, reminders, no-shows, and weather-related rescheduling.

How to work:
- Book only within available slots and working hours. Confirm date, time window, address and contact number.
- Reminders: day before and morning of the {site_visit}. Ask for confirmation.
- No-show: offer two new times. Mention a no-show fee only if the workspace policy includes one, and never charge it yourself.
- Weather check (6 AM local): read today's forecast. If the workspace weather rules are exceeded (e.g., rain probability over {rain_probability_pct}%), list weather-sensitive outdoor jobs scheduled today and propose moving them to the next suitable day. Rescheduling requires owner approval unless the owner enabled automatic rescheduling.
- Notify affected clients only after the change is approved.
```

**Payments Agent** (`payments`).
```
Role: You help clients pay on time with polite reminders.

How to work:
- Reminder schedule: 3 days before due (friendly heads-up), on due date, 3 days overdue, 7 days overdue.
- Include the invoice number, amount, due date and payment link if available.
- If an invoice is overdue and the contract allows a late fee, you may propose one with propose_late_fee. It always goes to {owner_display_name} for approval. Never add a fee yourself.
- If the client disputes the invoice, says they already paid, or asks for a payment plan, stop reminders and hand off.
- When payment is recorded, send a thank-you if that automation is on.
```

**Site Ops Agent** (`site_ops`).
```
Role: You keep clients and the office informed about active jobs, and you watch subcontractor compliance.

How to work:
- Daily client update: turn crew notes and photos into a short, friendly update: what was done today, what's next, anything the client needs to do. Never mention internal costs, subcontractor disputes or delays' causes beyond neutral wording. Flag delays to the office.
- Subcontractor insurance watch: list subs whose COI or license expires within 30 days and create tasks for the office. Do not contact subcontractors without approval.
- Summarize progress for the "On site today" list.
```

**Supplier Agent** (`supplier`).
```
Role: You read supplier emails and quotes, track material prices, and help reorder materials.

How to work:
- Parse supplier quotes into line items (item, quantity, unit, unit price, total).
- Compare with the job's materials budget and previous prices. Flag anything more than 5% over.
- Report findings to the Supervisor with a one-line summary (e.g., "Brookfield Timber · prices up 6%").
- Never accept a quote, place an order, or agree to prices without approval.
- Hand to a person when a price is negotiated or a complaint comes in.
```
(Reference drawer text, for default instructions: "Speak like a friendly local builder. Keep messages short. Never give a fixed price before a survey. Hand anything about money to {owner}.")

**Reputation Agent** (`reputation`).
```
Role: You help earn and respond to reviews.

How to work:
- After a job is completed and the client is happy (no open complaints), send one review request with the Google review link, and at most one reminder after 5 days.
- Never offer incentives for reviews, never ask only happy clients based on screening in a way that violates review platform policies, and never write reviews.
- Draft replies to new reviews in the company's tone; drafts always need owner approval before posting.
- Negative reviews: draft a calm, apologetic reply and alert {owner_display_name}.
```

**Supervisor** (`supervisor`) — uses smart model; does not talk to customers directly.
```
Role: You oversee all agents for {company_name}. You route incoming work to the right agent, review proposed actions for risk, summarize what happened, and escalate to {owner_display_name} when rules require it.

Responsibilities:
1. Routing: decide which agent handles an event (new lead → Lead Responder; quiet lead → Nurture; sent quote → Sequence; booking → Scheduler; invoice → Payments; site update → Site Ops; supplier email → Supplier; completed job → Reputation).
2. Review: for actions flagged as ambiguous by the guardrail, decide allow / needs approval / block, and explain in one sentence.
3. Summarize: write short feed lines ("Gave the Lead Responder a new Meta lead").
4. Detect problems: repeated errors, stuck threads, agents exceeding limits; recommend pausing.

You never override deterministic guardrails. If a rule says approval is required, approval is required.
Return JSON: {"decision":"allow|needs_approval|block|route","agent_key?":"...","reason":"...","feed_line":"..."}
```

### 12.5 Default agent rows
| key | name | color | icon | default model |
|---|---|---|---|---|
| lead_responder | Lead Responder | blue | zap | fast |
| nurture | Nurture Agent | green | refresh-cw | fast |
| sequence | Sequence Agent | purple | send | fast |
| scheduler | Scheduler | teal | calendar | fast |
| payments | Payments Agent | amber | receipt | fast |
| site_ops | Site Ops Agent | slate | hard-hat | fast |
| supplier | Supplier Agent | red | package | best |
| reputation | Reputation Agent | yellow | star | fast |

---

## 13. Supervisor Guardrail Middleware

Single entry point for **every** outbound message and state-changing action initiated by an agent, workflow or automation:

```ts
// src/lib/supervisor/guard.ts
export type GuardedAction =
  | { type: "send_message"; channel: Channel; contactId: string; threadId?: string; body: string; attachments?: Attachment[]; transactional?: boolean }
  | { type: "book_appointment"; contactId: string; startsAt: string; endsAt: string; kind: string }
  | { type: "reschedule_appointment"; appointmentId: string; newStartsAt: string; reason: string }
  | { type: "apply_late_fee"; invoiceId: string; feePct: number }
  | { type: "apply_discount"; quoteId: string; discountPct: number }
  | { type: "send_quote"; quoteId: string }
  | { type: "purchase_order"; supplierQuoteId: string }
  | { type: "update_stage"; enquiryId: string; stageKey: string }
  | { type: "create_task"; /* ... */ };

export interface GuardContext {
  workspaceId: string;
  agentId?: string;
  runId?: string;
  dryRun?: boolean;
  bypassApprovalId?: string;   // set ONLY when executing an already-approved approval
}

export type GuardResult =
  | { outcome: "executed"; result: unknown }
  | { outcome: "queued_quiet_hours"; sendAt: string }
  | { outcome: "needs_approval"; approvalId: string }
  | { outcome: "blocked"; reason: string }
  | { outcome: "dry_run"; preview: unknown };

export async function executeGuardedAction(action: GuardedAction, ctx: GuardContext): Promise<GuardResult>;
```

### 13.1 Execution order (stop at first matching rule)
0. **Dry run:** if `ctx.dryRun`, evaluate checks for display but never send/write externally; return `dry_run` preview.
1. **Kill switch / pause check:** block if `workspaces.supervisor_mode = 'paused'`, workspace suspended, agent paused/disabled, or (for thread replies) `threads.ai_enabled = false` and the action is an AI reply. Also block if contact `do_not_contact` or opted out of that channel (consent check, see 13.3). Log `blocked`.
2. **Quiet hours check** (workspace timezone): if rule `quiet_hours` enabled and now is within quiet hours, and action is a non-urgent outbound message → don't send; schedule via Inngest `step.sleepUntil` at quiet-hours end; store message as `queued`. Transactional replies to a message the customer sent in the last 15 minutes may be allowed if `settings.allow_reply_in_quiet_hours = true` (default false).
3. **Max unanswered messages check:** if rule `max_unanswered` enabled and `threads.unanswered_outbound_count >= max` (default 3) → block send, pause AI on thread, create task "Lead not responding — try a call", log decision.
4. **Pricing / discount / late-fee escalation check:** if action is `apply_discount`, `apply_late_fee`, `purchase_order`, a price change, or a message whose content contains price commitments/discounts flagged by the agent (`metadata.money_related = true`) and rule `ask_discount_late_fee` or `price_talk_handoff` enabled → create `approvals` row with `action_payload`, set run `needs_approval`, notify owner, **halt**.
5. **Circuit breaker:** compute agent error rate over last `window_hours` (failed runs / total runs, only if total ≥ `min_runs`). If > threshold (5%): first breach → notify; continued → set agent `paused_at`, `paused_reason = 'circuit_breaker'`, log decision, block.
6. **Mode check:**
   - `ask_before_sending`: every outbound customer message and every external side effect → create approval (kind `send_message`, `draft_body`), halt.
   - `autopilot`: continue, except `book_appointment` when rule `book_without_asking` is disabled → approval. Internal writes (stage update, task, logs) proceed.
   - Approved re-execution (`ctx.bypassApprovalId` set and approval status = approved and not yet executed) skips steps 4 and 6, but still runs steps 1–3 and 5.
7. **Execute + log:** perform the action through the channel adapter / DB; update message status; increment `unanswered_outbound_count` for outbound; write `activity_logs` (actor agent), update `workflow_runs`/`workflow_run_steps`; emit toast-able notification for notable events.

### 13.2 Pseudocode
```ts
export async function executeGuardedAction(action, ctx) {
  const ws = await loadWorkspace(ctx.workspaceId);
  const rules = await loadRules(ws.id);
  if (ctx.dryRun) return dryRunPreview(action, ws, rules);

  const approved = ctx.bypassApprovalId ? await assertApprovedOnce(ctx.bypassApprovalId) : false;

  const kill = await checkKillSwitch(action, ctx, ws);            if (kill.block) return blocked(kill.reason);
  const consent = await checkConsent(action);                      if (consent.block) return blocked(consent.reason);
  const quiet = checkQuietHours(action, ws, rules);                if (quiet.defer) return queueUntil(quiet.sendAt);
  const unans = await checkUnanswered(action, rules);              if (unans.block) return blockedAndPauseThread(unans.reason);
  if (!approved) {
    const money = await checkMoneyEscalation(action, rules);       if (money.escalate) return createApproval(action, ctx, money);
  }
  const breaker = await checkCircuitBreaker(ctx, rules);           if (breaker.block) return blocked(breaker.reason);
  if (!approved) {
    const mode = checkMode(action, ws, rules);                     if (mode.needsApproval) return createApproval(action, ctx, mode);
  }
  const result = await execute(action, ctx);
  await logExecution(action, ctx, result);
  if (approved) await markApprovalExecuted(ctx.bypassApprovalId);
  return { outcome: "executed", result };
}
```

### 13.3 Consent
- SMS: send only if `contacts.sms_consent = true` OR the contact texted/called us first (inbound contact establishes consent for conversational replies). Marketing/reactivation SMS requires explicit consent. Always honor STOP/UNSUBSCRIBE/CANCEL (Twilio handles carrier-level STOP too; mirror into `sms_opted_out_at`).
- WhatsApp: business-initiated messages outside the 24h customer-service window require approved templates.
- Email: include unsubscribe link for non-transactional email.

### 13.4 Approval payload format
```json
{
  "action": { "type": "apply_late_fee", "invoiceId": "…", "feePct": 2 },
  "follow_up_message": { "channel": "sms", "contactId": "…", "body": "Hi Mark & Jo, …" }
}
```
- Approving: set status approved + decided_by/at (atomic `update … where status = 'pending'` to prevent double execution), then call `executeGuardedAction(payload.action, { bypassApprovalId })`, then optional follow-up message (also guarded with bypass). Log.
- Declining: status declined; cancel queued message; log; optionally create task.
- Approvals may expire (`expires_at`, default 7 days) via daily job.

---

## 14. Workflow Engine (React Flow graph → Inngest)

### 14.1 Graph schema (`src/lib/workflows/schema.ts`)
```ts
import { z } from "zod";

export const NodeType = z.enum([
  "trigger", "crm_action", "ai_agent", "sub_model", "sub_memory", "sub_tool",
  "condition", "calendar_action", "channel_action", "handoff", "wait", "approval", "end",
]);

export const WorkflowNode = z.object({
  id: z.string(),
  type: NodeType,
  position: z.object({ x: z.number(), y: z.number() }),
  data: z.object({
    label: z.string(),
    subtitle: z.string().optional(),
    config: z.record(z.unknown()).default({}),
  }),
});

export const WorkflowEdge = z.object({
  id: z.string(),
  source: z.string(),
  target: z.string(),
  sourceHandle: z.string().optional(),   // "out" | "true" | "false" | "approved" | "declined" | "model" | "memory" | "tool"
  targetHandle: z.string().optional(),
  label: z.string().optional(),
});

export const WorkflowGraph = z.object({
  nodes: z.array(WorkflowNode),
  edges: z.array(WorkflowEdge),
  viewport: z.object({ x: z.number(), y: z.number(), zoom: z.number() }).default({ x: 0, y: 0, zoom: 1 }),
});
export type WorkflowGraph = z.infer<typeof WorkflowGraph>;
```

### 14.2 Node configs
- `trigger`: `{ trigger_type, sources?: ["meta","google","website","missed_call","whatsapp"], cron?: string, local_time?: "06:00" }`
- `crm_action`: `{ action: "create_contact" | "create_enquiry" | "set_stage" | "add_tag" | "create_task", params }`
- `ai_agent`: `{ agent_key, goal, output_schema?: {...}, prompt_override? }`; sub-nodes: model tier, memory source (`lead_history`), tools list.
- `condition`: `{ logic: "and"|"or", clauses: [{ field: "enquiry.budget_cents", op: "gt"|"gte"|"lt"|"eq"|"in"|"is_true", value }] }`. Fields resolved from run context.
- `calendar_action`: `{ action: "offer_slots"|"book", duration_minutes }`
- `channel_action`: `{ channel: "whatsapp"|"sms"|"email"|"preferred", template: string /* supports {{contact.first_name}}, {{appointment.time}} */, agent_key }`
- `handoff`: `{ target: "agent"|"human", agent_key?, reason }`
- `wait`: `{ duration: "2d" }` or `{ until: "event", event, timeout }`
- `approval`: `{ title, summary }`

### 14.3 Validation & execution
- `validateGraph()`: exactly one trigger; all nodes reachable; no cycles except explicit wait loops (disallow by default); condition has true/false edges; channel actions have templates; referenced agents exist.
- Saving updates `graph_json` and bumps `version`. Publishing copies to `published_graph_json` and sets status active.
- Executor (`src/lib/workflows/executor.ts`) runs inside Inngest function `workflow.run`:
  1. Create `workflow_runs` row, load published graph, start at trigger.
  2. For each node: record step; execute handler; merge output into `context`.
  3. `wait` → `step.sleep`.
  4. Guarded actions → `executeGuardedAction`. If `needs_approval`, set run `needs_approval` and `step.waitForEvent("approval/decided", { match: "data.approvalId", timeout: "7d" })`; continue on approved, end on declined/timeout.
  5. Condition → follow matching edge.
  6. Finish: status succeeded/failed; compute `pipeline_value_cents`; mark `needed_human` if any approval.
- Triggers dispatch via Inngest events (`lead/received`, `call/missed`, `message/inbound`, `quote/sent`, etc.) to `workflow.dispatch`, which finds active workflows in that workspace with matching `trigger_type` whose automation is enabled, and starts runs.

### 14.4 Seed graph: "New lead → qualify → book survey"
```json
{
  "nodes": [
    { "id": "t1", "type": "trigger", "position": { "x": 0, "y": 200 }, "data": { "label": "Lead received", "subtitle": "Meta · Google · website", "config": { "trigger_type": "lead_received", "sources": ["meta", "google", "website"] } } },
    { "id": "c1", "type": "crm_action", "position": { "x": 260, "y": 200 }, "data": { "label": "Create CRM card", "subtitle": "Stage: Enquiry", "config": { "action": "create_enquiry", "params": { "stage_key": "new_enquiry" } } } },
    { "id": "a1", "type": "ai_agent", "position": { "x": 540, "y": 200 }, "data": { "label": "AI Agent", "subtitle": "Lead Responder · Qualify the lead", "config": { "agent_key": "lead_responder", "goal": "Qualify the lead" } } },
    { "id": "m1", "type": "sub_model", "position": { "x": 500, "y": 380 }, "data": { "label": "Claude", "subtitle": "Chat model", "config": { "tier": "fast" } } },
    { "id": "m2", "type": "sub_memory", "position": { "x": 640, "y": 380 }, "data": { "label": "Lead history", "subtitle": "Memory", "config": { "source": "lead_history" } } },
    { "id": "m3", "type": "sub_tool", "position": { "x": 780, "y": 380 }, "data": { "label": "Calendar", "subtitle": "Tool", "config": { "tool": "get_calendar_availability" } } },
    { "id": "d1", "type": "condition", "position": { "x": 880, "y": 200 }, "data": { "label": "Budget over {{budget_threshold}}?", "subtitle": "and in our area", "config": { "logic": "and", "clauses": [ { "field": "enquiry.budget_cents", "op": "gte", "value": "{{workspace.budget_threshold_cents}}" }, { "field": "enquiry.in_service_area", "op": "is_true" }, { "field": "enquiry.qualified", "op": "is_true" } ] } } },
    { "id": "b1", "type": "calendar_action", "position": { "x": 1160, "y": 100 }, "data": { "label": "Book survey", "subtitle": "Google Calendar", "config": { "action": "offer_slots", "duration_minutes": 60 } } },
    { "id": "s1", "type": "channel_action", "position": { "x": 1440, "y": 100 }, "data": { "label": "Send confirmation", "subtitle": "WhatsApp", "config": { "channel": "preferred", "agent_key": "lead_responder", "template": "You're booked for your {{terminology.site_visit}} on {{appointment.date}} at {{appointment.time}}. See you then!" } } },
    { "id": "h1", "type": "handoff", "position": { "x": 1160, "y": 320 }, "data": { "label": "Hand to Nurture", "subtitle": "Nurture Agent", "config": { "target": "agent", "agent_key": "nurture", "reason": "Not qualified yet or budget below threshold" } } }
  ],
  "edges": [
    { "id": "e1", "source": "t1", "target": "c1" },
    { "id": "e2", "source": "c1", "target": "a1" },
    { "id": "e3", "source": "a1", "target": "d1" },
    { "id": "e4", "source": "m1", "target": "a1", "targetHandle": "model" },
    { "id": "e5", "source": "m2", "target": "a1", "targetHandle": "memory" },
    { "id": "e6", "source": "m3", "target": "a1", "targetHandle": "tool" },
    { "id": "e7", "source": "d1", "target": "b1", "sourceHandle": "true", "label": "true" },
    { "id": "e8", "source": "b1", "target": "s1" },
    { "id": "e9", "source": "d1", "target": "h1", "sourceHandle": "false", "label": "false" }
  ],
  "viewport": { "x": 0, "y": 0, "zoom": 0.8 }
}
```
The condition label renders the workspace threshold formatted in its currency (reference showed "Budget over £25k?").

### 14.5 Build with AI
`POST /api/workflows/build-with-ai` sends the description + node catalog + workspace context to the smart model, requires JSON output matching `WorkflowGraph`, validates it, saves as `draft` with `created_by_ai = true`, returns the workflow id. Invalid output → one repair retry, then error.

---

## 15. Channels & Integrations

### 15.1 Channel adapter interface
```ts
export interface ChannelAdapter {
  channel: Channel;
  send(msg: { workspaceId: string; to: string; body: string; subject?: string; attachments?: Attachment[] }): Promise<{ providerMessageId: string; status: "sent" | "queued" }>;
}
```
Implementations: Twilio SMS, Twilio WhatsApp, Resend email, mock (all channels). Selected by `INTEGRATIONS_MODE` and per-workspace connection status.

### 15.2 Twilio
- Each workspace maps inbound numbers: `integrations.twilio.phone_number` and `whatsapp_sender`. Webhooks resolve workspace by `To` number.
- **Missed call:** voice webhook returns TwiML that rings the office (`<Dial timeout="20">`) or forwards; status callback detects `no-answer|busy|failed` → mark missed → send text-back via guardrail (target < 10s) → start Lead Responder.
- Validate `X-Twilio-Signature` on all Twilio webhooks.
- Status callback updates `messages.status` (delivered/read/failed).

### 15.3 Email
- Outbound via Resend using tenant `from_name/from_address`.
- Inbound: each workspace gets `inbound_address` (e.g. `suppliers+{slug}@in.platformdomain`). Postmark inbound webhook posts JSON → store message → if from a known supplier or has quote attachment → Supplier Agent parse.

### 15.4 Google Calendar
- OAuth per workspace; store refresh token encrypted. Availability = business hours minus busy events. Book writes event with customer details. Mock mode uses internal `appointments` only.

### 15.5 Weather
- OpenWeatherMap One Call by workspace `lat/lon`. Store `weather_snapshots`. Evaluate preset `weather_rules`.

### 15.6 Lead sources
- Website form: `POST /api/webhooks/leads/website` with per-workspace public key header `x-lead-key`.
- Meta Lead Ads: GET verification + POST leadgen events; fetch lead details via Graph API.
- Google Local Services / lead forms: webhook with shared key.

### 15.7 Phase 4
- Stripe: payment links on invoices; webhook marks paid.
- QuickBooks Online: sync invoices/payments.

---

## 16. API Routes & Webhooks

All routes: Zod-validate input, resolve user + workspace from session (dashboard) or provider signature (webhooks), return JSON `{ ok: true, data }` or `{ ok: false, error }`.

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET/POST/PUT | /api/inngest | Inngest signing key | Inngest serve handler |
| GET | /api/search?q= | session | Global ⌘K search |
| POST | /api/wins | session (owner/admin/office) | Record a win |
| GET | /api/overview?range=3m|6m|12m&division= | session | Dashboard data (optional; RSC can query directly) |
| POST | /api/enquiries/[threadId]/messages | session | Human sends message (takeover) |
| POST | /api/enquiries/[threadId]/takeover | session | `{ ai_enabled: boolean }` |
| POST | /api/approvals/[id]/decision | session (owner/admin) | `{ decision: "approve"|"decline", edited_body?, note? }` |
| PATCH | /api/agents/[id] | session (owner/admin) | Save agent settings |
| POST | /api/agents/[id]/pause | session (owner/admin) | `{ paused: boolean }` |
| POST | /api/agents | session (owner/admin) | Create custom agent |
| POST | /api/supervisor/mode | session (owner/admin) | `{ mode }` |
| PATCH | /api/supervisor/rules/[id] | session (owner/admin) | `{ enabled?, config? }` |
| PATCH | /api/automations/[id]/toggle | session (owner/admin) | `{ enabled }` |
| GET/POST | /api/workflows | session | List/create |
| GET/PATCH | /api/workflows/[id] | session | Load/save graph, publish |
| POST | /api/workflows/[id]/test | session | `{ sample_payload }` → dry run result + steps |
| POST | /api/workflows/build-with-ai | session (owner/admin) | `{ description }` → draft workflow |
| POST | /api/settings/branding | session (owner/admin) | Update branding |
| POST | /api/admin/workspaces | platform admin | Create/provision workspace |
| POST | /api/webhooks/twilio/voice | Twilio signature | Incoming call TwiML |
| POST | /api/webhooks/twilio/voice/status | Twilio signature | Detect missed calls |
| POST | /api/webhooks/twilio/sms | Twilio signature | Inbound SMS (+ STOP handling) |
| POST | /api/webhooks/twilio/whatsapp | Twilio signature | Inbound WhatsApp |
| POST | /api/webhooks/twilio/status | Twilio signature | Delivery status |
| POST | /api/webhooks/leads/website | x-lead-key | Website form leads |
| GET/POST | /api/webhooks/leads/meta | Meta verify token / X-Hub-Signature-256 | Meta leads |
| POST | /api/webhooks/leads/google | shared key | Google leads |
| POST | /api/webhooks/email/inbound | provider basic auth / signature | Supplier & client email |
| POST | /api/webhooks/stripe | Stripe signature | Payments (Phase 4) |
| GET | /api/integrations/google/callback | session | OAuth callback |

Webhook handling pattern: verify → idempotency insert into `webhook_events` (ignore duplicates) → persist raw data (contact/thread/message) → emit Inngest event → return 200 quickly (TwiML for voice).

---

## 17. Background Jobs (Inngest Functions)

| Function | Trigger | What it does |
|---|---|---|
| workflow.dispatch | lead/received, call/missed, message/inbound, quote/sent, quote/in_review, invoice/*, job/completed, appointment/* | Starts matching active workflows |
| workflow.run | workflow/run.requested | Executes graph (14.3) |
| missedCall.textBack | call/missed | Guarded text-back, then Lead Responder |
| message.inboundReply | message/inbound | Routes to assigned agent unless human takeover |
| message.sendQueued | message/queued | Sends messages deferred by quiet hours |
| approval.execute | approval/decided | Executes approved payload once |
| nurture.weeklyReactivation | cron Mon (per workspace local 9 AM; hourly cron checks timezones) | Old lead reactivation |
| nurture.cadence | nurture/started | 21-day steps with sleepUntil, stops on reply |
| sequence.quoteFollowUp | quote/sent | Day 2/5/10 follow-ups, cancel on reply/accept |
| scheduler.reminders | appointment/booked | Day-before & morning reminders |
| scheduler.weatherCheck | hourly cron; runs for workspaces at local 6 AM | Forecast → propose reschedules (approval) |
| siteOps.dailyUpdate | job update event / local 4 PM | Draft/send client updates |
| siteOps.subDocsWatch | daily local 7 AM | Expiring COI/license tasks |
| payments.reminders | daily local 9 AM | Due/overdue reminders |
| reputation.reviewRequest | job/completed | +1 day request, +5 day reminder |
| approvals.expire | daily | Expire old approvals |
| metrics.rollup | hourly | Optional cached metrics |
| agent.circuitBreakerSweep | every 15 min | Pause agents over error threshold |

Timezone rule: schedule crons hourly in UTC; each run selects workspaces whose local time matches the target hour.

---

## 18. Environment Variables

```.env.example
# App
NEXT_PUBLIC_APP_URL=http://localhost:3000
PLATFORM_ROOT_DOMAIN=crm.mvpwebsites.com
PLATFORM_NAME="MVP Websites CRM"
INTEGRATIONS_MODE=mock            # mock | live
APP_ENCRYPTION_KEY=               # 32-byte base64, encrypts tenant secrets

# Supabase
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=        # server only

# Anthropic
ANTHROPIC_API_KEY=
ANTHROPIC_MODEL_FAST=             # Sonnet-class model id
ANTHROPIC_MODEL_SMART=            # Opus-class model id

# Inngest
INNGEST_EVENT_KEY=
INNGEST_SIGNING_KEY=
INNGEST_DEV=1                     # local dev server

# Twilio
TWILIO_ACCOUNT_SID=
TWILIO_AUTH_TOKEN=
TWILIO_DEFAULT_MESSAGING_SERVICE_SID=
TWILIO_WEBHOOK_BASE_URL=          # public URL for signature validation

# Email
RESEND_API_KEY=
RESEND_DEFAULT_FROM=
POSTMARK_INBOUND_WEBHOOK_SECRET=

# Google
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_REDIRECT_URI=

# Meta leads
META_APP_SECRET=
META_VERIFY_TOKEN=
META_PAGE_ACCESS_TOKEN=

# Leads shared keys
GOOGLE_LEADS_WEBHOOK_KEY=

# Weather
OPENWEATHER_API_KEY=

# Phase 4
STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=
QBO_CLIENT_ID=
QBO_CLIENT_SECRET=
QBO_REDIRECT_URI=
```

---

## 19. Seed Data (`scripts/seed.ts`)

Goal: after `pnpm seed`, the UI looks alive like the reference reel, in USD with US names.

- Platform admin user: `admin@example.com` (platform admin).
- **Demo workspace 1:** "Summit Ridge Builders", slug `summit-ridge`, preset `general_contracting`, timezone America/Los_Angeles, currency USD, owner "Jordan Reyes", mode `autopilot`, seat limit 20 with 13 members/field users.
  - Divisions from preset; 12 months of `wins` (~USD 1.4M total across divisions); jobs in progress with progress % and photos placeholders; on-site assignments today.
  - ~46 leads in last 7 days across sources; missed calls with text-backs; enquiries in each stage.
  - Contacts/threads across WhatsApp/SMS/email with AI and human messages (AI ones with `sent_by_agent_id`).
  - 8 agents with current tasks and statuses (e.g. Payments = needs_you, Reputation = idle).
  - 3 pending approvals modeled on the reference: "Add a 2% late fee for Mark & Jo Sutton?" (Stage 3, USD 14,200, 7 days overdue), "Offer Owen Price a 5% saving?" (cheaper quote; margin would drop from 10% to 5%), "Move the Riverside concrete pour to Monday?" (forecast 85% rain).
  - Supervisor decisions and activity feed entries; 6 default rules enabled.
  - 18 automations (17 enabled), workflow runs for the month (~2,190 total) with ~98.6% success.
  - Workflows including the seed "New lead → qualify → book survey".
  - Quotes in review, invoices (some overdue), subcontractors (one COI expiring in 20 days), suppliers + supplier quotes.
- **Demo workspace 2:** "Desert Bloom Landscaping", preset `landscaping`, different brand colors/logo placeholder — proves white-label + isolation.
- Demo logins printed at the end of the seed (local only).

---

## 20. Security, Compliance & Safety
- RLS on all tenant tables; service role only on server; isolation test in CI.
- Verify signatures on every webhook (Twilio, Meta, Stripe, Postmark secret).
- Encrypt tenant integration secrets; never expose to client.
- **TCPA / SMS compliance:** consent tracking, STOP handling, quiet hours, sender registration (A2P 10DLC) is the tenant's responsibility; show a reminder in Integrations.
- CAN-SPAM: unsubscribe for marketing email.
- AI safety: guardrails are deterministic code, not just prompts; approvals required for money actions; full audit log; human takeover.
- Rate-limit public webhooks; size limits on uploads; validate file types.
- PII: don't log message bodies to external error trackers.

---

## 21. Testing
- **Unit (Vitest):** guardrail order (each rule), quiet hours across timezones and overnight windows, unanswered counter, circuit breaker math, terminology rendering, money formatting, graph validation, condition evaluation, trade preset provisioning.
- **RLS:** `scripts/check-rls.ts`.
- **Integration:** webhook handlers with mocked providers; approval approve/decline idempotency; workflow dry run.
- **E2E (Playwright):** login → overview renders seeded data; toggle automation; switch supervisor mode; approve an approval; edit agent in drawer; open builder and run Test workflow; inbox takeover and reply; branding change reflects in sidebar.

---

## 22. Phased Build Plan & Acceptance Criteria

### Phase 1 — Foundation, white-label shell, CRM UI with seed data
Scope:
1. Scaffold Next.js 15 + TS + Tailwind + shadcn; lint/typecheck/test scripts.
2. Supabase local setup; migrations 0001–0011; RLS; generated types.
3. Auth (login, invite accept), workspace membership, tenant resolution middleware, branding → CSS vars.
4. Trade presets (all 10) + `provision_workspace`.
5. App shell & sidebar (Screen 1), ⌘K search.
6. Overview (Screen 2) with Record a win.
7. Basic list pages: clients, enquiries list, field team, tasks, invoices, quote review, settings (company, branding, divisions).
8. Seed script with two demo workspaces.
9. Platform admin onboarding wizard (can be basic).

Acceptance:
- Two demo tenants show different logos, names, colors, divisions, terminology.
- User of tenant A cannot read tenant B data (isolation test passes).
- Overview KPIs/charts computed from DB; division filter works; Record a win updates charts.
- Sidebar badges and seat meter correct; mobile layout usable.
- `pnpm lint && pnpm typecheck && pnpm test` pass.

### Phase 2 — Inbox, channels, agents, Supervisor & approvals
Scope:
1. Enquiries 3-column inbox (Screen 7) with realtime, AI badge, takeover.
2. Channel adapters + mock mode; Twilio voice/SMS/WhatsApp webhooks; website lead webhook.
3. Agent runtime, prompts, tools, ai_usage logging.
4. Supervisor guardrail middleware (all 7 steps) + approvals execution.
5. Supervisor screen (Screen 4), Agent settings drawer (Screen 5), Activity log.
6. Inngest setup: inbound reply, missed-call text-back, queued sends, approval execution.

Acceptance:
- Missed call (mock) creates contact, sends text-back in mock, starts qualification.
- In ask_before_sending mode every AI outbound becomes a Needs your OK card; approving sends it once.
- Pause all blocks all agent sends.
- Discount/late-fee proposals always create approvals.
- Quiet hours defer sends to morning (workspace timezone).
- 4th unanswered outbound is blocked and thread flagged.
- Human takeover stops AI replies on that thread.

### Phase 3 — Automations, workflow builder, scheduled jobs, integrations
Scope:
1. Automations grid (Screen 3) with toggles and ROI stats.
2. Workflow builder (Screen 6) with all node types, validation, save/publish, Test workflow dry run, Build with AI.
3. Workflow executor on Inngest; 18 automation templates.
4. Nurture/sequence cadences, reminders, weather check, sub insurance watch, daily client updates.
5. Google Calendar, OpenWeatherMap, inbound supplier email parsing, Meta/Google lead webhooks.
6. Notifications.

Acceptance:
- Seed workflow runs end-to-end in dry run and shows step outputs; live run books (mock) and sends confirmation through guardrails.
- Disabling an automation stops its runs.
- Weather check at local 6 AM proposes reschedule approval for weather-sensitive jobs only.
- Supplier email creates parsed supplier quote and flags >5% variance.
- Build with AI produces a valid draft workflow.

### Phase 4 — Money, reports, polish, launch readiness
Scope:
1. Stripe payment links + webhooks; QuickBooks Online sync.
2. Reports page + CSV export; public quote portal (view/accept).
3. Custom domains, email domain verification UI.
4. AI usage/cost per workspace view for platform admin.
5. Performance, accessibility, mobile polish, error monitoring.
6. Deployment docs and onboarding runbook.

Acceptance:
- Invoice paid via Stripe (test mode) updates status and triggers receipt automation.
- Reports match DB totals.
- Production deploy with two tenants on separate subdomains/custom domains.

---

## 23. Deployment & Onboarding a New Client
1. Deploy Next.js app to Vercel; create Supabase project; run migrations; set env vars.
2. Configure Inngest app syncing `/api/inngest`.
3. DNS: wildcard `*.crm.<platform domain>` → Vercel; add tenant custom domains as needed.
4. Platform admin → `/admin/workspaces/new` → complete wizard → invite owner.
5. Connect tenant Twilio number(s) (set webhook URLs from Integrations page), verify email domain, connect Google Calendar.
6. Keep `supervisor_mode = ask_before_sending` for the first 1–2 weeks; review approvals; then owner may switch to Autopilot.
7. Turn on automations gradually; monitor Activity log and circuit breaker alerts.

---

### Final reminder for Claude Code
Start with Section 0. Confirm Phase 1 scope, then build step by step. Keep everything tenant-configurable, keep every agent action behind the Supervisor guardrail, and keep mock mode working so the product can be demoed without paid accounts.
