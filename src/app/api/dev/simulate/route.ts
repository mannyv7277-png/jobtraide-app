import { z } from "zod";
import { emit } from "@/inngest/emit";
import { fail, MANAGERS, ok, readJson, requireApi } from "@/lib/api/session";
import { integrationsMode } from "@/lib/channels";
import { normalizePhone } from "@/lib/channels/phone";
import { handleWebsiteLead } from "@/lib/inbound/leads";
import { recordMissedCall } from "@/lib/inbound/missed-call";
import { handleInboundText } from "@/lib/inbound/text";
import { db } from "@/lib/supervisor/store";

const Body = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("missed_call"), from: z.string().min(7) }),
  z.object({
    kind: z.literal("inbound_text"),
    from: z.string().min(7),
    body: z.string().min(1).max(1000),
    channel: z.enum(["sms", "whatsapp"]).default("sms"),
  }),
  z.object({
    kind: z.literal("website_lead"),
    name: z.string().max(120).optional(),
    phone: z.string().optional(),
    email: z.string().optional(),
    message: z.string().max(1000).optional(),
  }),
]);

/**
 * Mock mode only: run the same intake code a Twilio / website webhook would, so the flows can be
 * tried without a phone number. Disabled when INTEGRATIONS_MODE=live.
 */
export async function POST(req: Request) {
  if (integrationsMode() !== "mock") return fail("Simulator is only available in mock mode", 404);
  const auth = await requireApi(MANAGERS);
  if (!auth.ok) return auth.response;
  const parsed = Body.safeParse(await readJson(req));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid simulation");
  const input = parsed.data;
  const { data: ws } = await db().from("workspaces").select("integrations").eq("id", auth.workspaceId).single();
  const ourNumber = ((ws?.integrations as { twilio?: { phone_number?: string } })?.twilio?.phone_number ?? "+15550000000") as string;

  if (input.kind === "missed_call") {
    const from = normalizePhone(input.from);
    if (!from) return fail("Enter a phone number");
    const data = await recordMissedCall({ workspaceId: auth.workspaceId, from, to: ourNumber, callSid: `CAsim${Date.now()}`, status: "no-answer" });
    const result = await emit("call/missed", data);
    return ok({ threadId: data.threadId, result });
  }
  if (input.kind === "inbound_text") {
    const r = await handleInboundText({
      workspaceId: auth.workspaceId,
      channel: input.channel,
      from: input.from,
      body: input.body,
      providerMessageId: `SMsim${Date.now()}`,
    });
    const result =
      !r.optedOut && r.aiEnabled ? await emit("message/inbound", { workspaceId: auth.workspaceId, threadId: r.threadId, messageId: r.messageId }) : null;
    return ok({ threadId: r.threadId, optedOut: r.optedOut, result });
  }
  if (!input.phone && !input.email) return fail("Enter a phone or email");
  const lead = await handleWebsiteLead(auth.workspaceId, {
    name: input.name,
    phone: input.phone,
    email: input.email || undefined,
    message: input.message,
    sms_consent: true,
  });
  const result = await emit("lead/received", lead);
  return ok({ threadId: lead.threadId, result });
}
