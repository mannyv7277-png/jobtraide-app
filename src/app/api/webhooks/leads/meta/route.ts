import { after } from "next/server";
import { emit } from "@/inngest/emit";
import { metaFieldsToLead, verifyMetaSignature } from "@/lib/inbound/lead-sources";
import { handleWebsiteLead, WebsiteLeadSchema } from "@/lib/inbound/leads";
import { workspaceIdByMetaPage } from "@/lib/inbound/tenant";
import { claimWebhookEvent } from "@/lib/inbound/webhook-events";

export const runtime = "nodejs";

const live = () => process.env.INTEGRATIONS_MODE === "live";

/** Meta webhook verification handshake (hub.challenge). */
export function GET(req: Request) {
  const u = new URL(req.url);
  const token = process.env.META_VERIFY_TOKEN;
  if (u.searchParams.get("hub.mode") === "subscribe" && token && u.searchParams.get("hub.verify_token") === token) {
    return new Response(u.searchParams.get("hub.challenge") ?? "", { status: 200 });
  }
  return new Response("Forbidden", { status: 403 });
}

interface LeadgenChange {
  field: string;
  value: { leadgen_id?: string; page_id?: string; form_id?: string; field_data?: { name: string; values?: string[] }[] };
}

/** Graph API lookup for the lead's answers (live mode). */
async function fetchLeadFields(leadgenId: string) {
  const token = process.env.META_PAGE_ACCESS_TOKEN;
  if (!token) return null;
  const res = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(leadgenId)}?access_token=${encodeURIComponent(token)}`);
  if (!res.ok) return null;
  const body = (await res.json()) as { field_data?: { name: string; values?: string[] }[] };
  return body.field_data ?? null;
}

/** Meta (Facebook/Instagram) lead ads (spec 15.6). Signed with META_APP_SECRET. */
export async function POST(req: Request) {
  const raw = await req.text();
  const secret = process.env.META_APP_SECRET;
  if (secret) {
    if (!verifyMetaSignature(raw, req.headers.get("x-hub-signature-256"), secret)) return new Response("Bad signature", { status: 401 });
  } else if (live()) {
    return new Response("META_APP_SECRET is not set", { status: 503 });
  }
  let body: { entry?: { id?: string; changes?: LeadgenChange[] }[] };
  try {
    body = JSON.parse(raw);
  } catch {
    return Response.json({ ok: false, error: "Body must be JSON" }, { status: 400 });
  }

  const created: string[] = [];
  for (const entry of body.entry ?? []) {
    for (const change of entry.changes ?? []) {
      if (change.field !== "leadgen") continue;
      const v = change.value ?? {};
      const workspaceId = await workspaceIdByMetaPage(v.page_id ?? entry.id);
      if (!workspaceId || !v.leadgen_id) continue;
      const fields = (live() ? await fetchLeadFields(v.leadgen_id) : null) ?? v.field_data ?? [];
      const parsed = WebsiteLeadSchema.safeParse(metaFieldsToLead(fields, v.leadgen_id));
      if (!parsed.success) continue;
      const fresh = await claimWebhookEvent("leads.meta", `${workspaceId}:${v.leadgen_id}`, change, workspaceId);
      if (!fresh) continue;
      const lead = await handleWebsiteLead(workspaceId, parsed.data, "meta");
      created.push(lead.enquiryId);
      after(() => emit("lead/received", lead));
    }
  }
  // Meta retries anything that isn't a 200, so unknown pages are acknowledged too.
  return Response.json({ ok: true, data: { enquiries: created } });
}
