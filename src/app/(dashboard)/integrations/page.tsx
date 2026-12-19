import { headers } from "next/headers";
import {
  CopyField,
  DisconnectGoogle,
  EmailForm,
  MetaPageForm,
  QuickBooksActions,
  RotateLeadKey,
  PaymentOptionsForm,
  StripeAccountForm,
  StripeConnectActions,
  TwilioForm,
  WeatherForm,
} from "@/components/integrations/integration-forms";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { integrationsMode } from "@/lib/channels";
import { googleConfigured } from "@/lib/integrations/google-calendar";
import { qboConfig, qboConfigured, qboConnected } from "@/lib/integrations/quickbooks";
import { readPaymentOptions } from "@/lib/payment-options";
import { stripeConfig } from "@/lib/integrations/stripe";
import { formatDateTime } from "@/lib/tenant/format";
import { createClient } from "@/lib/supabase/server";
import { canManage, requireWorkspace } from "@/lib/tenant/server";

type Status = "connected" | "mock" | "not_set";

function StatusBadge({ status }: { status: Status }) {
  if (status === "connected") return <Badge variant="success">Connected</Badge>;
  if (status === "mock") return <Badge variant="ai">Mock mode</Badge>;
  return <Badge variant="warning">Not set up</Badge>;
}

async function baseUrl() {
  const configured = process.env.TWILIO_WEBHOOK_BASE_URL ?? process.env.NEXT_PUBLIC_APP_URL;
  if (configured) return configured.replace(/\/$/, "");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  return `${h.get("x-forwarded-proto") ?? "http"}://${host}`;
}

/** Spec Screen list: provider cards with status, numbers, and webhook URLs to copy. */
export default async function IntegrationsPage({ searchParams }: { searchParams: Promise<{ google?: string; quickbooks?: string; stripe?: string }> }) {
  const { google: googleResult, quickbooks: qboResult, stripe: stripeResult } = await searchParams;
  const { workspace, role } = await requireWorkspace();
  const supabase = await createClient();
  const { data } = await supabase.from("workspaces").select("integrations, settings, weather, slug").eq("id", workspace.id).single();
  const integrations = (data?.integrations ?? {}) as {
    twilio?: Record<string, string | null>;
    google_calendar?: { refresh_token_encrypted?: string; connected_email?: string | null };
    meta?: { page_id?: string | null };
  };
  const settings = (data?.settings ?? {}) as { email?: Record<string, string | null>; website_lead_key?: string; google_leads_key?: string };
  const weather = (data?.weather ?? {}) as { lat?: number | null; lon?: number | null; location_label?: string | null; rules?: Record<string, number> };
  const gcal = integrations.google_calendar ?? {};
  const gcalConnected = !!gcal.refresh_token_encrypted;
  const inboundDomain = process.env.INBOUND_EMAIL_DOMAIN ?? "in.example.com";
  const twilio = integrations.twilio ?? {};
  const email = settings.email ?? {};
  const mode = integrationsMode();
  const live = mode === "live";
  const platformTwilio = Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN);
  const platformEmail = Boolean(process.env.RESEND_API_KEY);
  const disabled = !canManage(role);
  const base = await baseUrl();

  const twilioStatus: Status = !twilio.phone_number ? "not_set" : live && platformTwilio ? "connected" : "mock";
  const emailStatus: Status = !email.from_address ? "not_set" : live && platformEmail ? "connected" : "mock";
  const leadUrl = `${base}/api/webhooks/leads/website`;
  const gcalStatus: Status = !gcalConnected ? "not_set" : live ? "connected" : "mock";
  const weatherStatus: Status = weather.lat == null || weather.lon == null ? "not_set" : live && process.env.OPENWEATHER_API_KEY ? "connected" : "mock";
  const RULE_LABEL: Record<string, string> = {
    rain_probability_pct: "Rain chance ≥ {v}%",
    wind_mph: "Wind ≥ {v} mph",
    temp_min_f: "Below {v}°F",
    temp_max_f: "Above {v}°F",
    heat_index_f: "Heat index ≥ {v}°F",
    humidity_pct: "Humidity ≥ {v}%",
  };
  const ruleText = Object.entries(weather.rules ?? {})
    .filter(([k, v]) => RULE_LABEL[k] && v != null)
    .map(([k, v]) => RULE_LABEL[k]!.replace("{v}", String(v)));
  const stripeCfg = stripeConfig({ integrations: (data?.integrations ?? {}) as Record<string, unknown> });
  const stripeState: "none" | "pending" | "active" | "demo" = !stripeCfg.account_id
    ? "none"
    : stripeCfg.demo
      ? "demo"
      : stripeCfg.card_payments_status === "active" || stripeCfg.card_payments_status == null
        ? "active"
        : "pending";
  const stripeStatus: Status =
    stripeState === "none"
      ? "not_set"
      : stripeState === "demo" || !live || !process.env.STRIPE_SECRET_KEY
        ? "mock"
        : stripeState === "active"
          ? "connected"
          : "not_set";
  const stripeNotice: Record<string, string> = {
    connected: "Stripe is connected. Invoice payments now go to your own Stripe account.",
    pending: "Stripe still needs a few details before you can take payments. Press Finish Stripe setup to continue.",
    not_configured: "Stripe isn't set up on this server yet (STRIPE_SECRET_KEY and live mode).",
    error: "Stripe didn't finish connecting. Try again.",
  };
  const payOptions = readPaymentOptions(data?.settings);
  const qbo = qboConfig({ integrations: (data?.integrations ?? {}) as Record<string, unknown> });
  const qboState = qboConnected(qbo);
  const qboNotice: Record<string, string> = {
    connected: "QuickBooks connected.",
    not_configured: "QuickBooks sign-in isn't set up on this server yet (QBO_CLIENT_ID, QBO_CLIENT_SECRET, QBO_REDIRECT_URI).",
    invalid: "That QuickBooks sign-in link expired. Try again.",
    error: "QuickBooks didn't finish connecting. Try again.",
  };
  const googleNotice: Record<string, string> = {
    connected: "Google Calendar connected.",
    not_configured: "Google sign-in isn't set up on this server yet (GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI).",
    denied: "Google access was declined.",
    invalid: "That Google sign-in link expired. Try again.",
    error: "Google didn't finish connecting. Try again.",
  };

  return (
    <div className="space-y-5">
      <PageHeader title="Integrations" />
      {!live && (
        <div className="rounded-2xl border border-brand-ai/30 bg-brand-ai/5 px-4 py-3 text-sm">
          <span className="font-medium">Mock mode is on.</span> Messages are recorded in the app but nothing is sent to customers. Use the simulator on
          Inquiries to try a missed call or an inbound text.
        </div>
      )}

      <Card className="space-y-4">
        <CardHeader className="mb-0">
          <div>
            <CardTitle>Phone, SMS and WhatsApp (Twilio)</CardTitle>
            <CardDescription>Calls and texts to your business number open inquiries; missed calls get an automatic text-back.</CardDescription>
          </div>
          <StatusBadge status={twilioStatus} />
        </CardHeader>
        <TwilioForm
          disabled={disabled}
          values={{
            phone_number: twilio.phone_number ?? "",
            whatsapp_sender: twilio.whatsapp_sender ?? "",
            forward_to: twilio.forward_to ?? "",
            messaging_service_sid: twilio.messaging_service_sid ?? "",
          }}
        />
        <div className="grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2">
          <CopyField label="Voice webhook (A call comes in)" value={`${base}/api/webhooks/twilio/voice`} />
          <CopyField label="Messaging webhook (A message comes in)" value={`${base}/api/webhooks/twilio/sms`} />
          <CopyField label="WhatsApp webhook" value={`${base}/api/webhooks/twilio/whatsapp`} />
          <CopyField label="Status callback" value={`${base}/api/webhooks/twilio/status`} />
        </div>
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">
          Texting customers in the US needs A2P 10DLC registration for your number, and you are responsible for consent. Customers who reply STOP are opted out
          automatically; quiet hours are set in Settings.
        </p>
      </Card>

      <Card className="space-y-4">
        <CardHeader className="mb-0">
          <div>
            <CardTitle>Email sender</CardTitle>
            <CardDescription>Quotes, invoices and agent emails go out from this address.</CardDescription>
          </div>
          <StatusBadge status={emailStatus} />
        </CardHeader>
        <EmailForm
          disabled={disabled}
          values={{ from_name: email.from_name ?? workspace.name, from_address: email.from_address ?? "", reply_to: email.reply_to ?? "" }}
        />
      </Card>

      <Card className="space-y-4">
        <CardHeader className="mb-0">
          <div>
            <CardTitle>Website lead form</CardTitle>
            <CardDescription>
              POST name, phone, email and message as JSON or a form. Each lead becomes an inquiry and the lead responder replies.
            </CardDescription>
          </div>
          <StatusBadge status={settings.website_lead_key ? "connected" : "not_set"} />
        </CardHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <CopyField label="Endpoint" value={leadUrl} />
          <CopyField label="Lead key (send as x-lead-key header or ?key=)" value={settings.website_lead_key ?? ""} />
        </div>
        <RotateLeadKey disabled={disabled} />
      </Card>

      {googleResult && googleNotice[googleResult] ? (
        <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm">{googleNotice[googleResult]}</div>
      ) : null}

      <Card className="space-y-4">
        <CardHeader className="mb-0">
          <div>
            <CardTitle>Google Calendar</CardTitle>
            <CardDescription>
              Busy times on your calendar are kept free when agents offer slots, and bookings and moves are added to it.
              {gcal.connected_email ? ` Connected as ${gcal.connected_email}.` : ""}
            </CardDescription>
          </div>
          <StatusBadge status={gcalStatus} />
        </CardHeader>
        <div className="flex flex-wrap items-center gap-2">
          {gcalConnected ? (
            <DisconnectGoogle disabled={disabled} />
          ) : (
            <a
              href="/api/integrations/google/start"
              aria-disabled={disabled}
              className={`inline-flex h-8 items-center rounded-xl bg-brand-primary px-3 text-sm font-medium text-brand-primary-foreground hover:opacity-90 ${disabled ? "pointer-events-none opacity-50" : ""}`}
            >
              Connect Google Calendar
            </a>
          )}
          {!googleConfigured() && <span className="text-xs text-ink-muted">Needs Google OAuth keys on the server.</span>}
        </div>
      </Card>

      <Card className="space-y-4">
        <CardHeader className="mb-0">
          <div>
            <CardTitle>Weather check</CardTitle>
            <CardDescription>
              Each morning at 6 the forecast is checked for tomorrow&apos;s weather-sensitive jobs, and a reschedule is proposed for your OK when it trips a
              rule.
            </CardDescription>
          </div>
          <StatusBadge status={weatherStatus} />
        </CardHeader>
        <WeatherForm
          disabled={disabled}
          values={{ lat: weather.lat?.toString() ?? "", lon: weather.lon?.toString() ?? "", location_label: weather.location_label ?? "" }}
        />
        {ruleText.length > 0 && (
          <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
            <span className="text-xs text-ink-muted">Rules from your trade:</span>
            {ruleText.map((r) => (
              <Badge key={r}>{r}</Badge>
            ))}
          </div>
        )}
      </Card>

      <Card className="space-y-4">
        <CardHeader className="mb-0">
          <div>
            <CardTitle>Lead ads (Meta and Google)</CardTitle>
            <CardDescription>Leads from Facebook, Instagram and Google lead forms become inquiries, just like website leads.</CardDescription>
          </div>
          <StatusBadge status={integrations.meta?.page_id || settings.google_leads_key ? (live ? "connected" : "mock") : "not_set"} />
        </CardHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-3">
            <CopyField label="Meta webhook (leadgen)" value={`${base}/api/webhooks/leads/meta`} />
            <MetaPageForm disabled={disabled} pageId={integrations.meta?.page_id ?? ""} />
          </div>
          <div className="space-y-3">
            <CopyField label="Google lead form webhook URL" value={`${base}/api/webhooks/leads/google`} />
            <CopyField label="Google key" value={settings.google_leads_key ?? "Issue a key first"} />
            <RotateLeadKey disabled={disabled} kind="google" />
          </div>
        </div>
      </Card>

      {stripeResult && stripeNotice[stripeResult] ? (
        <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm">{stripeNotice[stripeResult]}</div>
      ) : null}

      <Card className="space-y-4">
        <CardHeader className="mb-0">
          <div>
            <CardTitle>Card and bank payments (Stripe)</CardTitle>
            <CardDescription>
              Connect your Stripe account so clients can pay invoices by card or bank transfer from their payment link. Money goes straight to your Stripe
              account and on to your bank. No Stripe account yet? Connect with Stripe creates one in a few minutes.
            </CardDescription>
          </div>
          <StatusBadge status={stripeStatus} />
        </CardHeader>
        <div className="space-y-2">
          {stripeState === "pending" ? (
            <p className="text-sm text-ink-muted">Stripe is reviewing your details or needs more information before you can take payments.</p>
          ) : null}
          {stripeState === "active" || stripeState === "demo" ? (
            <p className="text-sm text-ink-muted">
              Connected{stripeState === "demo" ? " (demo)" : ""}: <span className="font-mono text-xs">{stripeCfg.account_id}</span>
            </p>
          ) : null}
          <StripeConnectActions state={stripeState} live={live} disabled={disabled} />
        </div>
        {!live && <p className="text-xs text-ink-muted">In mock mode the Pay button on a payment link records a test payment. No card is charged.</p>}
        <details className="text-sm">
          <summary className="cursor-pointer text-ink-muted">Advanced</summary>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            <CopyField label="Stripe webhook (checkout.session.completed)" value={`${base}/api/webhooks/stripe`} />
            <StripeAccountForm disabled={disabled} accountId={stripeCfg.account_id && !stripeCfg.demo ? stripeCfg.account_id : ""} />
          </div>
        </details>
      </Card>

      <Card className="space-y-4">
        <CardHeader className="mb-0">
          <div>
            <CardTitle>Other ways to pay</CardTitle>
            <CardDescription>
              Checks, Zelle, bank transfers or your own Square or PayPal link. These show on every invoice&apos;s payment page. When the money arrives, press
              Record payment on the invoice.
            </CardDescription>
          </div>
        </CardHeader>
        <PaymentOptionsForm
          disabled={disabled}
          values={{ instructions: payOptions.instructions ?? "", link_url: payOptions.link_url ?? "", link_label: payOptions.link_label ?? "" }}
        />
      </Card>

      {qboResult && qboNotice[qboResult] ? <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm">{qboNotice[qboResult]}</div> : null}

      <Card className="space-y-4">
        <CardHeader className="mb-0">
          <div>
            <CardTitle>QuickBooks Online</CardTitle>
            <CardDescription>
              Sent invoices and recorded payments are copied to your QuickBooks company, so your books stay in step.
              {qbo.last_sync_at ? ` Last sync ${formatDateTime(qbo.last_sync_at, workspace)}.` : ""}
            </CardDescription>
          </div>
          <StatusBadge status={qboState === "live" ? "connected" : qboState === "mock" ? "mock" : "not_set"} />
        </CardHeader>
        <div className="flex flex-wrap items-center gap-2">
          <QuickBooksActions connected={!!qboState} live={live} disabled={disabled} />
          {live && !qboConfigured() && <span className="text-xs text-ink-muted">Needs QuickBooks OAuth keys on the server.</span>}
        </div>
        {qbo.last_error ? <p className="rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700">Last sync failed: {qbo.last_error}</p> : null}
      </Card>

      <Card className="space-y-4">
        <CardHeader className="mb-0">
          <div>
            <CardTitle>Supplier emails</CardTitle>
            <CardDescription>
              Ask suppliers to send quotes to this address. Prices are read automatically and anything more than 5% over budget or their last price is flagged.
            </CardDescription>
          </div>
          <StatusBadge status={live && process.env.POSTMARK_INBOUND_WEBHOOK_SECRET ? "connected" : "mock"} />
        </CardHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <CopyField label="Inbound address" value={`suppliers+${data?.slug ?? ""}@${inboundDomain}`} />
          <CopyField label="Inbound webhook (Postmark)" value={`${base}/api/webhooks/email/inbound`} />
        </div>
      </Card>
    </div>
  );
}
