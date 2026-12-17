import { after } from "next/server";
import { emit } from "@/inngest/emit";
import { normalizePhone } from "@/lib/channels/phone";
import { claimWebhookEvent } from "@/lib/inbound/webhook-events";
import { recordMissedCall } from "@/lib/inbound/missed-call";
import { workspaceIdByNumber } from "@/lib/inbound/tenant";
import { db } from "@/lib/supervisor/store";
import { signedUrl, twiml, verifyTwilio, xmlEscape } from "@/lib/webhooks/twilio";

export const runtime = "nodejs";

/** Incoming call: ring the office for 20s; the Dial action reports no-answer/busy → missed call. */
export async function POST(req: Request) {
  const v = await verifyTwilio(req);
  if (!v.ok) return v.response;
  const p = v.params;
  const workspaceId = await workspaceIdByNumber(p.To);
  if (!workspaceId) return twiml("<Say>Sorry, this number is not in service.</Say><Hangup/>");

  const { data: ws } = await db().from("workspaces").select("name, integrations").eq("id", workspaceId).single();
  const forward = normalizePhone(((ws?.integrations as { twilio?: { forward_to?: string } })?.twilio ?? {}).forward_to);
  await claimWebhookEvent("twilio.voice", p.CallSid ?? null, p, workspaceId);

  if (!forward) {
    // No office line to ring: every call is a missed call, texted back right away.
    if (p.From && p.CallSid) {
      const data = await recordMissedCall({ workspaceId, from: p.From, to: p.To ?? "", callSid: p.CallSid, status: "no-answer" });
      after(() => emit("call/missed", data));
    }
    return twiml(`<Say>Thanks for calling ${xmlEscape(ws?.name ?? "us")}. We'll text you right back.</Say><Hangup/>`);
  }
  const action = new URL("/api/webhooks/twilio/voice/status", signedUrl(req)).toString();
  return twiml(`<Dial timeout="20" action="${xmlEscape(action)}" method="POST">${xmlEscape(forward)}</Dial>`);
}
