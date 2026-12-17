import { claimWebhookEvent } from "@/lib/inbound/webhook-events";
import { db } from "@/lib/supervisor/store";
import { verifyTwilio } from "@/lib/webhooks/twilio";

export const runtime = "nodejs";

const MAP: Record<string, "sent" | "delivered" | "read" | "failed" | "queued"> = {
  accepted: "queued",
  queued: "queued",
  sending: "queued",
  sent: "sent",
  delivered: "delivered",
  read: "read",
  failed: "failed",
  undelivered: "failed",
};

/** Delivery status callback → messages.status / delivered_at / read_at (spec 15.2). */
export async function POST(req: Request) {
  const v = await verifyTwilio(req);
  if (!v.ok) return v.response;
  const p = v.params;
  const raw = (p.MessageStatus ?? p.SmsStatus ?? "").toLowerCase();
  const status = MAP[raw];
  if (!p.MessageSid || !status) return new Response(null, { status: 204 });
  const fresh = await claimWebhookEvent("twilio.status", `${p.MessageSid}:${raw}`, p, null);
  if (!fresh) return new Response(null, { status: 204 });

  const now = new Date().toISOString();
  const patch =
    status === "delivered"
      ? { status, delivered_at: now }
      : status === "read"
        ? { status, read_at: now }
        : status === "failed"
          ? { status, error: `Twilio ${raw}${p.ErrorCode ? ` (${p.ErrorCode})` : ""}` }
          : { status };
  // Never move a message backwards (e.g. a late "sent" after "delivered").
  const order = ["queued", "sent", "delivered", "read"];
  const { data: msg } = await db().from("messages").select("id, status").eq("provider_message_id", p.MessageSid).maybeSingle();
  if (msg && (status === "failed" || order.indexOf(status) > order.indexOf(msg.status))) {
    await db().from("messages").update(patch).eq("id", msg.id);
  }
  return new Response(null, { status: 204 });
}
