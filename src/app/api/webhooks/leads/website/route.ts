import { after } from "next/server";
import { emit } from "@/inngest/emit";
import { handleWebsiteLead, WebsiteLeadSchema } from "@/lib/inbound/leads";
import { workspaceIdByLeadKey } from "@/lib/inbound/tenant";
import { claimWebhookEvent } from "@/lib/inbound/webhook-events";

export const runtime = "nodejs";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "content-type, x-lead-key",
};

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: CORS });

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

/** Website form leads (spec 15.6). Auth: per-workspace public key in x-lead-key. JSON or form posts. */
export async function POST(req: Request) {
  const workspaceId = await workspaceIdByLeadKey(req.headers.get("x-lead-key") ?? new URL(req.url).searchParams.get("key"));
  if (!workspaceId) return json({ ok: false, error: "Invalid lead key" }, 401);

  let raw: Record<string, unknown>;
  const type = req.headers.get("content-type") ?? "";
  try {
    if (type.includes("application/json")) raw = (await req.json()) as Record<string, unknown>;
    else {
      const form = await req.formData();
      raw = Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === "string"));
      if (typeof raw.sms_consent === "string") raw.sms_consent = ["true", "on", "1", "yes"].includes(raw.sms_consent);
    }
  } catch {
    return json({ ok: false, error: "Body must be JSON or a form" }, 400);
  }
  const parsed = WebsiteLeadSchema.safeParse(raw);
  if (!parsed.success) return json({ ok: false, error: parsed.error.issues.map((i) => i.message).join("; ") }, 422);

  const fresh = await claimWebhookEvent(
    "leads.website",
    parsed.data.external_id ? `${workspaceId}:${parsed.data.external_id}` : null,
    parsed.data,
    workspaceId,
  );
  if (!fresh) return json({ ok: true, data: { duplicate: true } });

  const lead = await handleWebsiteLead(workspaceId, parsed.data);
  after(() => emit("lead/received", lead));
  return json({ ok: true, data: { enquiryId: lead.enquiryId } });
}
