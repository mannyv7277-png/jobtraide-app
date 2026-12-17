import { headers } from "next/headers";
import { CopyField, EmailForm, RotateLeadKey, TwilioForm } from "@/components/integrations/integration-forms";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { integrationsMode } from "@/lib/channels";
import { createClient } from "@/lib/supabase/server";
import { canManage, requireWorkspace } from "@/lib/tenant/server";

type Status = "connected" | "mock" | "not_set" | "later";

function StatusBadge({ status }: { status: Status }) {
  if (status === "connected") return <Badge variant="success">Connected</Badge>;
  if (status === "mock") return <Badge variant="ai">Mock mode</Badge>;
  if (status === "later") return <Badge>Phase 3</Badge>;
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
export default async function IntegrationsPage() {
  const { workspace, role } = await requireWorkspace();
  const supabase = await createClient();
  const { data } = await supabase.from("workspaces").select("integrations, settings").eq("id", workspace.id).single();
  const integrations = (data?.integrations ?? {}) as { twilio?: Record<string, string | null> };
  const settings = (data?.settings ?? {}) as { email?: Record<string, string | null>; website_lead_key?: string };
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

  return (
    <div className="space-y-5">
      <PageHeader title="Integrations" />
      {!live && (
        <div className="rounded-2xl border border-brand-ai/30 bg-brand-ai/5 px-4 py-3 text-sm">
          <span className="font-medium">Mock mode is on.</span> Messages are recorded in the app but nothing is sent to customers. Use the simulator on
          Enquiries to try a missed call or an inbound text.
        </div>
      )}

      <Card className="space-y-4">
        <CardHeader className="mb-0">
          <div>
            <CardTitle>Phone, SMS and WhatsApp (Twilio)</CardTitle>
            <CardDescription>Calls and texts to your business number open enquiries; missed calls get an automatic text-back.</CardDescription>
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
              POST name, phone, email and message as JSON or a form. Each lead becomes an enquiry and the lead responder replies.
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

      <Card>
        <CardHeader className="mb-0">
          <div>
            <CardTitle>Google Calendar</CardTitle>
            <CardDescription>Two-way sync for site visits and job days.</CardDescription>
          </div>
          <StatusBadge status="later" />
        </CardHeader>
      </Card>
    </div>
  );
}
