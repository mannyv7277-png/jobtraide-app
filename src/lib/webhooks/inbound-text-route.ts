import "server-only";
import { after } from "next/server";
import { emit } from "@/inngest/emit";
import { claimWebhookEvent } from "@/lib/inbound/webhook-events";
import { workspaceIdByNumber } from "@/lib/inbound/tenant";
import { handleInboundText } from "@/lib/inbound/text";
import { twiml, verifyTwilio } from "./twilio";

/** Shared handler for inbound SMS and WhatsApp: store (STOP honored at once), then the assigned agent replies unless a person took over. */
export async function inboundTextRoute(req: Request, channel: "sms" | "whatsapp"): Promise<Response> {
  const v = await verifyTwilio(req);
  if (!v.ok) return v.response;
  const p = v.params;
  const workspaceId = await workspaceIdByNumber(p.To, channel === "whatsapp" ? "whatsapp" : "phone");
  if (!workspaceId || !p.From || !p.MessageSid) return twiml();
  const fresh = await claimWebhookEvent(`twilio.${channel}`, p.MessageSid, p, workspaceId);
  if (!fresh) return twiml();

  const media = Array.from({ length: Number(p.NumMedia ?? 0) }, (_, i) => ({ path: p[`MediaUrl${i}`] ?? "", mime: p[`MediaContentType${i}`] })).filter(
    (m) => m.path,
  );
  const r = await handleInboundText({ workspaceId, channel, from: p.From, body: p.Body ?? "", providerMessageId: p.MessageSid, media });
  if (!r.optedOut && r.aiEnabled) after(() => emit("message/inbound", { workspaceId, threadId: r.threadId, messageId: r.messageId }));
  return twiml();
}
