# Deployment

How to put the platform into production: the app runs as one Cloudflare Worker (built with [vinext](https://github.com/cloudflare/vinext), Cloudflare's Next.js-on-Workers build), one Supabase project, Inngest for background jobs, and a wildcard subdomain so every tenant gets `{slug}.{PLATFORM_ROOT_DOMAIN}`. Tenants can add their own domain later (Settings → Domains).

Everything works in mock mode (`INTEGRATIONS_MODE=mock`) with only Supabase configured, so a first deploy can go out before any paid integration is connected.

## 1. Supabase

The production project is **jobtraide** (ref `usabfmtclxpltkeejdxq`, us-west-1, Pro org). Migrations 0001–0015 are already applied.

1. For a new project: create it (Pro plan: daily backups, no pausing), then apply the migrations:
   ```bash
   npx supabase link --project-ref <ref>
   npx supabase db push        # applies supabase/migrations in order
   ```
2. Authentication → URL configuration: set **Site URL** to `https://{PLATFORM_ROOT_DOMAIN}` and add `https://*.{PLATFORM_ROOT_DOMAIN}/**` plus each tenant custom domain (`https://crm.theircompany.com/**`) to **Redirect URLs**, so magic links and invites return to the right tenant.
3. Project Settings → API: copy the project URL, the anon (publishable) key and the service role key for the env file below. The service role key is server-only.
4. Create the first platform admin: sign up once on the deployed app, then run in the SQL editor
   ```sql
   update profiles set is_platform_admin = true where id = (select id from auth.users where email = 'you@yourcompany.com');
   ```

## 2. Cloudflare

The platform lives on a hostname in a zone on the Cloudflare account. Production uses `jobtraide.mvpwebsites.com` (`PLATFORM_ROOT_DOMAIN`), so tenants get `{slug}.jobtraide.mvpwebsites.com`. The Worker is attached only to the hostnames you list, so other sites on the zone are untouched.

1. **Deploy credentials.** My Profile → API Tokens → Create token → "Edit Cloudflare Workers" template (add Zone → Workers Routes → Edit for the zone). Note the token and the Account ID (Workers & Pages overview, right column).
2. **Production env file.** Make a private file in `.env` format with every value from `.env.example` you use (at least the Supabase three, `NEXT_PUBLIC_APP_URL`, `PLATFORM_ROOT_DOMAIN`, `NEXT_PUBLIC_PLATFORM_NAME`, `INTEGRATIONS_MODE`, `APP_ENCRYPTION_KEY`). Keys left out stay in mock mode.

   | Variable | Value |
   | --- | --- |
   | `NEXT_PUBLIC_APP_URL` | `https://{PLATFORM_ROOT_DOMAIN}` |
   | `PLATFORM_ROOT_DOMAIN` | `jobtraide.mvpwebsites.com` |
   | `NEXT_PUBLIC_PLATFORM_NAME`, `PLATFORM_NAME` | name shown on the platform login page |
   | `INTEGRATIONS_MODE` | `mock` until the integrations below are connected, then `live` |
   | `APP_ENCRYPTION_KEY` | `openssl rand -base64 32` (encrypts tenant OAuth tokens; never rotate without re-connecting tenants) |
   | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | from Supabase |
   | `ANTHROPIC_API_KEY` | enables the real agents (unset = deterministic mock agents) |
   | `INNGEST_EVENT_KEY`, `INNGEST_SIGNING_KEY` | from Inngest (step 3) |

   `NEXT_PUBLIC_*` values are baked in at build time; the rest become encrypted Worker secrets.
3. **GitHub secrets.** Repo → Settings → Secrets and variables → Actions → New repository secret: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, and `PRODUCTION_ENV` (paste the whole env file).
4. **Deploy.** Actions → **Deploy to Cloudflare** → Run workflow. It builds the Worker (`pnpm build:vinext`) and runs `cf deploy --prebuilt --secrets-file .env.production`. The Worker is named `jobtraide` and is reachable at `jobtraide.<account>.workers.dev` right away (that host shows the platform, not a tenant).
   From a laptop instead: put the file at `.env.production` and run `pnpm deploy:cloudflare` after `npx cf login`.
5. **Domains.** The deploy attaches each hostname in `WORKER_DOMAINS` (default: just `PLATFORM_ROOT_DOMAIN`) to the Worker as a Workers Custom Domain. Cloudflare creates the DNS record and a certificate for it, including two-level tenant hosts like `acme.jobtraide.mvpwebsites.com`, at no extra cost. To give a tenant its branded address, add `{slug}.{PLATFORM_ROOT_DOMAIN}` to `WORKER_DOMAINS` in `PRODUCTION_ENV` and deploy again. Tenants can always sign in on the platform host; the subdomain only brands the login page.
6. **Tenant custom domains (later).** For a tenant's own domain (`crm.theircompany.com`) on a zone you don't own, use Cloudflare for SaaS: SSL/TLS → Custom Hostnames, fallback origin `customers.{PLATFORM_ROOT_DOMAIN}` attached to the Worker, and `CF_SAAS_API_TOKEN` / `CF_SAAS_ZONE_ID` in the env file so Check DNS registers the hostname. Until then, tenant domains are verified but need their hostname added under Custom Hostnames by hand.

## 3. Inngest

1. Create an Inngest app and copy the event key and signing key into the env file.
2. Sync the app: Inngest → Apps → Sync new app → `https://{PLATFORM_ROOT_DOMAIN}/api/inngest`. Re-sync after a deploy that changes background jobs.
3. The crons (hourly scheduled automations, 5-minute message sweep, nightly approval expiry) are defined in code and appear after the sync.

## 4. Integrations (switch `INTEGRATIONS_MODE=live` when ready)

| Service | Platform setup | Per-tenant setup (Integrations page) |
| --- | --- | --- |
| **Twilio** (calls, SMS, WhatsApp) | `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_WEBHOOK_BASE_URL` = app URL. US texting needs A2P 10DLC registration. | Business number, then paste the webhook URLs shown into the number's settings in Twilio. |
| **Resend** (email out) | `RESEND_API_KEY`, `RESEND_DEFAULT_FROM` | Settings → Domains → Email sending domain, add the DNS records, Check. Then set the From address on Integrations. |
| **Postmark** (supplier email in) | Inbound server → webhook `{app}/api/webhooks/email/inbound` with basic auth password `POSTMARK_INBOUND_WEBHOOK_SECRET`; MX for `INBOUND_EMAIL_DOMAIN` → Postmark. | Suppliers write to `suppliers+{slug}@INBOUND_EMAIL_DOMAIN`. |
| **Stripe** (card and bank payments) | Turn on **Connect** for your Stripe account (platform, SaaS model) and enable Accounts v2. `STRIPE_SECRET_KEY`. Two webhook endpoints, both to `{app}/api/webhooks/stripe` with events `checkout.session.completed` and `checkout.session.async_payment_succeeded`: one for **your account** (secret → `STRIPE_WEBHOOK_SECRET`) and one for **connected accounts** (secret → `STRIPE_CONNECT_WEBHOOK_SECRET`). Optional `STRIPE_PLATFORM_FEE_PERCENT` takes a cut of each payment. Use test keys first. | Owner presses **Connect with Stripe** and finishes Stripe's onboarding (creates their own account, paid out to their bank). Payments then go to their account, not yours. |
| **QuickBooks Online** | Intuit developer app with scope `com.intuit.quickbooks.accounting`; redirect URI `{app}/api/integrations/quickbooks/callback`; set `QBO_CLIENT_ID`, `QBO_CLIENT_SECRET`, `QBO_REDIRECT_URI`, `QBO_ENVIRONMENT` (`sandbox` first, then `production`). | Connect QuickBooks, then Sync now. |
| **Google Calendar** | OAuth client (Web), redirect `{app}/api/integrations/google/callback`; `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`. Publish the consent screen. | Connect Google Calendar. |
| **Meta lead ads** | `META_APP_SECRET`, `META_VERIFY_TOKEN`, `META_PAGE_ACCESS_TOKEN`; webhook `{app}/api/webhooks/leads/meta` (field `leadgen`). | Facebook page ID. |
| **OpenWeatherMap** | `OPENWEATHER_API_KEY` | Latitude/longitude on Integrations. |

OAuth redirect URIs use the main app host, so tenants connect Google/QuickBooks while signed in on `{PLATFORM_ROOT_DOMAIN}` (or set the redirect per custom domain in the provider console).

## 5. Monitoring

- Server errors (pages, route handlers, server actions) and error-page views are logged as one JSON line each; filter the Worker's logs (Workers & Pages → jobtraide → Logs; observability is on) on `"level":"error"`.
- Set `ERROR_WEBHOOK_URL` to a Slack or Discord incoming webhook to get a one-line alert per distinct error (at most every 10 minutes).
- Platform admin → AI usage shows model cost per workspace per month.
- Inngest's dashboard shows failed background jobs; the Activity log in each workspace shows everything agents did.

## 6. Verify the deploy (Phase 4 acceptance)

1. `https://{PLATFORM_ROOT_DOMAIN}/login` shows the platform name.
2. As platform admin, create two workspaces in `/admin/workspaces/new` (e.g. slugs `acme` and `bolt`).
3. Add `acme.{PLATFORM_ROOT_DOMAIN},bolt.{PLATFORM_ROOT_DOMAIN}` to `WORKER_DOMAINS` and deploy again. Open `https://acme.{PLATFORM_ROOT_DOMAIN}/login` and `https://bolt.{PLATFORM_ROOT_DOMAIN}/login`: each shows its own name and colors.
4. For one tenant, add a custom domain in Settings → Domains, create the CNAME, press Check DNS, and open it: same tenant branding, valid certificate.
5. Sign in as each owner and confirm neither can see the other's data (`pnpm check:rls` against the production database URL also verifies every table has RLS).
6. Stripe test mode: open an invoice's payment link, pay with `4242 4242 4242 4242`, and confirm the invoice turns Paid and (with the receipt automation on) the thank-you message appears in the client's conversation.

## 7. Updating

- Merge to `main`, then run **Deploy to Cloudflare**. When a PR adds a migration, apply it first (`npx supabase db push`, or the Supabase SQL editor); migrations are additive.
- Changing a secret: update `PRODUCTION_ENV` and run the deploy again.
- Rollback: Workers & Pages → jobtraide → Deployments → pick the previous version → Deploy.
- Re-sync Inngest if background jobs changed.

## Local Workers runtime

`pnpm dev:vinext` runs the app inside `workerd` (the Workers runtime) on port 3001, reading secrets from `.env.local`. `pnpm dev` (Next.js) still works and is what the tests use. If `pnpm typecheck` complains about `.next/types` after running both, delete `.next`.
