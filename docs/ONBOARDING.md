# Onboarding a new client (runbook)

For the platform team, when a contractor signs up. Takes about an hour of your time spread over the first two weeks. Spec section 23.

## Before the call

- [ ] Get from the client: company name, trade, divisions they sell, service area (ZIP + radius), timezone, currency, logo (square and wide), brand colors, owner name and email, the phone number customers call today, and whether they use QuickBooks Online and Google Calendar.
- [ ] Decide the workspace address: `{slug}.{PLATFORM_ROOT_DOMAIN}` (slug: 3–40 lowercase letters, digits or dashes).

## Day 1: create the workspace

1. Platform admin → **Workspaces → New**. Pick the trade preset (it fills divisions, terminology, qualification questions and weather rules), enter the company details, and invite the owner. The wizard provisions agents, Supervisor rules, pipeline stages and all 18 automations (most start **off**).
2. Open the workspace (Workspaces → Open) and check **Settings**:
   - Company & locale: timezone, currency, locale, service area.
   - Branding: logo, colors, app name. Preview on the login page at the tenant address.
   - Divisions & terminology: rename anything that doesn't match how they talk ("site visit" vs "estimate", "crew" vs "field team").
   - Team & seats: invite office staff (role *office*) and field staff (*field*).
3. Confirm **Supervisor mode = Ask before sending**. Leave it there for the first one to two weeks.

## Day 1: connect channels (Integrations page)

1. **Phone/SMS:** buy or port a Twilio number (A2P 10DLC registration for US texting can take days, start early). Enter it, and paste the four webhook URLs into the number's settings. Set "Forward calls to" to the owner's mobile.
2. **Email:** Settings → Domains → Email sending domain. Send the client the DNS records, press Check once they're added, then set the From name and address.
3. **Website form:** give their web person the endpoint and lead key shown on Integrations.
4. **Google Calendar:** the owner signs in and presses Connect Google Calendar (so agents never offer busy times).
5. **Payments:** the owner presses **Connect with Stripe** and finishes Stripe's onboarding (business details, ID, bank account; a few minutes). Until Stripe shows Connected, card payments are off for them. Under **Other ways to pay**, add their check, Zelle or bank-transfer instructions (and a Square or PayPal link if they use one). Show the office **Record payment** on Invoices for checks and transfers. Send yourself a test invoice link and check it shows their branding and instructions.
6. **QuickBooks:** if they use it, the owner presses Connect QuickBooks, then Sync now. Check one invoice appears in QuickBooks.
7. **Lead ads / weather / supplier email:** as needed (Meta page ID, location for the 6 AM weather check, suppliers write to the inbound address shown).
8. **Custom domain (optional):** Settings → Domains → App address, e.g. `crm.theircompany.com`; they add one CNAME; press Check DNS.

## Week 1: supervised running

- Turn automations on gradually from **Automations**: start with *New lead → qualify & book*, *Missed call text-back*, *Appointment reminders*, then quotes, then invoices and payments (*Payment received → thank you*), then reviews and reactivation.
- Each day, review **Approvals** with the owner. Edits and declines teach you which rules to tighten (Settings → Supervisor rules).
- Watch the **Activity log** and the circuit-breaker alerts in notifications.

## Week 2: hand-over

- If approvals are mostly approved unchanged, the owner may switch Supervisor mode to **Autopilot** (discounts, late fees and purchase orders still always ask).
- Show the owner **Reports** (monthly summary and CSV export) and the **Overview** cards.
- Check **Platform admin → AI usage** for the workspace's first-month AI cost against their plan.

## If something goes wrong

- Messages not arriving: Integrations shows each channel's status; Twilio's console shows webhook errors; mock mode banner means `INTEGRATIONS_MODE` isn't `live`.
- Payments not marking invoices paid: Stripe → Webhooks → the endpoint's recent deliveries (must be 200); the invoice must have been paid through its payment link.
- Pause everything instantly: Supervisor → **Pause all** (customers' replies still create tasks for the team).
