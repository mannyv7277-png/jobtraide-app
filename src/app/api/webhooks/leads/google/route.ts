import { after } from "next/server";
import { emit } from "@/inngest/emit";
import { googleColumnsToLead } from "@/lib/inbound/lead-sources";
import { handleWebsiteLead, WebsiteLeadSchema } from "@/lib/inbound/leads";
import { workspaceIdByGoogleKey } from "@/lib/inbound/tenant";
import { claimWebhookEvent } from "@/lib/inbound/webhook-events";

export const runtime = "nodejs";

interface GoogleLeadBody {
  lead_id?: string;
  google_key?: string;
  is_test?: boolean;
  user_column_data?: { column_id: string; string_value?: string }[];
}

/** Google Ads lead form extension webhook (spec 15.6). Auth: the per-workspace key set as google_key. */
export async function POST(req: Request) {
  let body: GoogleLeadBody;
  try {
    body = (await req.json()) as GoogleLeadBody;
  } catch {
    return Response.json({ ok: false, error: "Body must be JSON" }, { status: 400 });
  }
  const workspaceId = await workspaceIdByGoogleKey(body.google_key);
  if (!workspaceId) return Response.json({ ok: false, error: "Invalid google_key" }, { status: 401 });

  const parsed = WebsiteLeadSchema.safeParse(googleColumnsToLead(body.user_column_data ?? [], body.lead_id));
  if (!parsed.success) return Response.json({ ok: false, error: parsed.error.issues.map((i) => i.message).join("; ") }, { status: 422 });

  const fresh = await claimWebhookEvent("leads.google", body.lead_id ? `${workspaceId}:${body.lead_id}` : null, body, workspaceId);
  if (!fresh) return Response.json({ ok: true, data: { duplicate: true } });

  const lead = await handleWebsiteLead(workspaceId, parsed.data, "google");
  after(() => emit("lead/received", lead));
  return Response.json({ ok: true, data: { enquiryId: lead.enquiryId } });
}
