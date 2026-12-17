# Deployment

How to put the platform into production: one Next.js app on Vercel, one Supabase project, Inngest for background jobs, and a wildcard subdomain so every tenant gets `{slug}.{PLATFORM_ROOT_DOMAIN}`. Tenants can add their own domain later (Settings → Domains).

Everything works in mock mode (`INTEGRATIONS_MODE=mock`) with only Supabase configured, so a first deploy can go out before any paid integration is connected.

## 1. Supabase

1. Create a project (Pro plan recommended for production: daily backups, no pausing). Pick the region closest to your customers.
2. Apply the migrations from this repo:
   ```bash
   npx supabase link --project-ref <ref>
   npx supabase db push        # applies supabase/migrations/0001…0014 in order
   ```
3. Authentication → URL configuration: set **Site URL** to `https://app.{PLATFORM_ROOT_DOMAIN}` (or your main tenant URL) and add `https://*.{PLATFORM_ROOT_DOMAIN}/**` plus each tenant custom domain (`https://crm.theircompany.com/**`) to **Redirect URLs**, so magic links and invites return to the right tenant.
4. Copy the project URL, anon key and service role key for the env vars below. The service role key is server-only.
5. Create the first platform admin: sign up once, then run in the SQL editor
   ```sql
   update profiles set is_platform_admin = true where id = (select id from auth.users where email = 'you@yourcompany.com');
   ```

## 2. Vercel

1. Import the GitHub repo. Framework: Next.js. Install command `pnpm install`, build `pnpm build`.
2. Set the environment variables (Production and Preview). See `.env.example` for the full list; the minimum is:

   | Variable | Value |
   | --- | --- |
   | `NEXT_PUBLIC_APP_URL` | `https://app.{PLATFORM_ROOT_DOMAIN}` |
   | `PLATFORM_ROOT_DOMAIN` | e.g. `crm.mvpwebsites.com` |
   | `NEXT_PUBLIC_PLATFORM_NAME` | name shown on the platform login page |
   | `INTEGRATIONS_MODE` | `mock` until the integrations below are connected, then `live` |
   | `APP_ENCRYPTION_KEY` | `openssl rand -base64 32` (encrypts tenant OAuth tokens; never rotate without re-connecting tenants) |
   | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | from Supabase |
   | `ANTHROPIC_API_KEY` | enables the real agents (unset = deterministic mock agents) |
   | `INNGEST_EVENT_KEY`, `INNGEST_SIGNING_KEY` | from Inngest (step 3) |

3. Domains (Project → Settings → Domains): add `{PLATFORM_ROOT_DOMAIN}` and the wildcard `*.{PLATFORM_ROOT_DOMAIN}`. Vercel needs its nameservers on the parent domain for wildcard certificates; follow the prompt it shows.
4. Optional, for tenant custom domains to get certificates automatically: set `VERCEL_TOKEN` (a token with access to the project), `VERCEL_PROJECT_ID` and, for a team, `VERCEL_TEAM_ID`. Without them, add each verified tenant domain in the Vercel dashboard by hand.

## 3. Inngest

1. Create an Inngest app and copy the event key and signing key into Vercel.
2. Sync the app: Inngest → Apps → Sync new app → `https://app.{PLATFORM_ROOT_DOMAIN}/api/inngest`. Re-sync after each deploy (or install the Vercel integration, which does it automatically).
3. The crons (hourly scheduled automations, 5-minute message sweep, nightly approval expiry) are defined in code and appear after the sync.

## 4. Integrations (switch `INTEGRATIONS_MODE=live` when ready)

| Service | Platform setup | Per-tenant setup (Integrations page) |
| --- | --- | --- |
| **Twilio** (calls, SMS, WhatsApp) | `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_WEBHOOK_BASE_URL` = app URL. US texting needs A2P 10DLC registration. | Business number, then paste the webhook URLs shown into the number's settings in Twilio. |
| **Resend** (email out) | `RESEND_API_KEY`, `RESEND_DEFAULT_FROM` | Settings → Domains → Email sending domain, add the DNS records, Check. Then set the From address on Integrations. |
| **Postmark** (supplier email in) | Inbound server → webhook `{app}/api/webhooks/email/inbound` with basic auth password `POSTMARK_INBOUND_WEBHOOK_SECRET`; MX for `INBOUND_EMAIL_DOMAIN` → Postmark. | Suppliers write to `suppliers+{slug}@INBOUND_EMAIL_DOMAIN`. |
| **Stripe** (card payments) | `STRIPE_SECRET_KEY`; Developers → Webhooks → endpoint `{app}/api/webhooks/stripe`, events `checkout.session.completed` and `checkout.session.async_payment_succeeded`; copy its signing secret to `STRIPE_WEBHOOK_SECRET`. Use test keys first. | Optional Stripe Connect account id (`acct_…`) so money goes to the contractor's own Stripe account. |
| **QuickBooks Online** | Intuit developer app with scope `com.intuit.quickbooks.accounting`; redirect URI `{app}/api/integrations/quickbooks/callback`; set `QBO_CLIENT_ID`, `QBO_CLIENT_SECRET`, `QBO_REDIRECT_URI`, `QBO_ENVIRONMENT` (`sandbox` first, then `production`). | Connect QuickBooks, then Sync now. |
| **Google Calendar** | OAuth client (Web), redirect `{app}/api/integrations/google/callback`; `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`. Publish the consent screen. | Connect Google Calendar. |
| **Meta lead ads** | `META_APP_SECRET`, `META_VERIFY_TOKEN`, `META_PAGE_ACCESS_TOKEN`; webhook `{app}/api/webhooks/leads/meta` (field `leadgen`). | Facebook page ID. |
| **OpenWeatherMap** | `OPENWEATHER_API_KEY` | Latitude/longitude on Integrations. |

OAuth redirect URIs use the main app host, so tenants connect Google/QuickBooks while signed in on `app.{PLATFORM_ROOT_DOMAIN}` (or set the redirect per custom domain in the provider console).

## 5. Monitoring

- Server errors (pages, route handlers, server actions) and error-page views are logged as one JSON line each; filter Vercel logs on `"level":"error"`.
- Set `ERROR_WEBHOOK_URL` to a Slack or Discord incoming webhook to get a one-line alert per distinct error (at most every 10 minutes).
- Platform admin → AI usage shows model cost per workspace per month.
- Inngest's dashboard shows failed background jobs; the Activity log in each workspace shows everything agents did.

## 6. Verify the deploy (Phase 4 acceptance)

1. `https://app.{PLATFORM_ROOT_DOMAIN}/login` shows the platform name.
2. As platform admin, create two workspaces in `/admin/workspaces/new` (e.g. slugs `acme` and `bolt`).
3. Open `https://acme.{PLATFORM_ROOT_DOMAIN}/login` and `https://bolt.{PLATFORM_ROOT_DOMAIN}/login`: each shows its own name and colors.
4. For one tenant, add a custom domain in Settings → Domains, create the CNAME, press Check DNS, and open it: same tenant branding, valid certificate.
5. Sign in as each owner and confirm neither can see the other's data (`pnpm check:rls` against the production database URL also verifies every table has RLS).
6. Stripe test mode: open an invoice's payment link, pay with `4242 4242 4242 4242`, and confirm the invoice turns Paid and (with the receipt automation on) the thank-you message appears in the client's conversation.

## 7. Updating

- Push to `main` → Vercel deploys. Run `npx supabase db push` first when a PR adds a migration (migrations are additive).
- Re-sync Inngest if functions changed (automatic with the Vercel integration).
