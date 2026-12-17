import { after } from "next/server";
import { emit } from "@/inngest/emit";
import { claimWebhookEvent } from "@/lib/inbound/webhook-events";
import { MISSED_STATUSES, recordMissedCall } from "@/lib/inbound/missed-call";
import { workspaceIdByNumber } from "@/lib/inbound/tenant";
import { db } from "@/lib/supervisor/store";
import { twiml, verifyTwilio } from "@/lib/webhooks/twilio";

export const runtime = "nodejs";

/** Dial action / call status callback: no-answer, busy or failed → missed call → text-back (spec 15.2). */
export async function POST(req: Request) {
  const v = await verifyTwilio(req);
  if (!v.ok) return v.response;
  const p = v.params;
  const status = (p.DialCallStatus ?? p.CallStatus ?? "").toLowerCase();
  const workspaceId = await workspaceIdByNumber(p.To);
  if (!workspaceId || !p.CallSid) return twiml();

  const fresh = await claimWebhookEvent("twilio.voice.status", `${p.CallSid}:${status}`, p, workspaceId);
  if (!fresh) return twiml(); // retry of a delivery we already handled

  if (MISSED_STATUSES.has(status) && p.From) {
    const data = await recordMissedCall({
      workspaceId,
      from: p.From,
      to: p.To ?? "",
      callSid: p.CallSid,
      status,
      durationSeconds: Number(p.CallDuration ?? 0) || null,
    });
    after(() => emit("call/missed", data));
    return twiml("<Say>Sorry we missed you. We'll text you right back.</Say><Hangup/>");
  }
  await db()
    .from("call_logs")
    .upsert(
      {
        workspace_id: workspaceId,
        from_number: p.From ?? "",
        to_number: p.To ?? "",
        twilio_call_sid: p.CallSid,
        status,
        missed: false,
        duration_seconds: Number(p.DialCallDuration ?? p.CallDuration ?? 0) || null,
      },
      { onConflict: "twilio_call_sid" },
    );
  return twiml();
}
