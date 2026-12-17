import { z } from "zod";
import { fail, ok, readJson, requireApi, STAFF } from "@/lib/api/session";
import { checkConsent } from "@/lib/supervisor/checks";
import { deliverMessage } from "@/lib/supervisor/executor";
import { db, loadContact, loadWorkspace, logActivity } from "@/lib/supervisor/store";

const Body = z.object({
  body: z.string().trim().min(1).max(4000),
  channel: z.enum(["sms", "whatsapp", "email"]).optional(),
  subject: z.string().max(200).optional(),
  internal_note: z.boolean().optional(),
  pause_ai: z.boolean().optional(),
});

/** A person sends from the inbox. Sending pauses the AI on the thread unless they untick it (spec 9.7). */
export async function POST(req: Request, { params }: { params: Promise<{ threadId: string }> }) {
  const auth = await requireApi(STAFF);
  if (!auth.ok) return auth.response;
  const parsed = Body.safeParse(await readJson(req));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid message");
  const { threadId } = await params;

  const { data: thread } = await db().from("threads").select("id, contact_id, channel").eq("workspace_id", auth.workspaceId).eq("id", threadId).maybeSingle();
  if (!thread) return fail("Conversation not found", 404);
  const ws = await loadWorkspace(auth.workspaceId);
  if (!ws) return fail("Workspace not found", 404);

  const internal = parsed.data.internal_note === true;
  const channel = internal
    ? "internal"
    : (parsed.data.channel ?? (thread.channel === "web" || thread.channel === "meta" || thread.channel === "google" ? "sms" : thread.channel));
  if (!internal) {
    // People can reply to anyone who hasn't opted out; the consent rules still apply.
    const consent = checkConsent(
      { type: "send_message", channel, contactId: thread.contact_id, body: parsed.data.body },
      await loadContact(auth.workspaceId, thread.contact_id),
      new Date(),
    );
    if (consent.stop) return fail(consent.reason, 409);
  }

  const result = await deliverMessage({
    ws,
    contactId: thread.contact_id,
    channel: internal ? thread.channel : channel,
    internalNote: internal,
    body: parsed.data.body,
    subject: parsed.data.subject,
    threadId: channel === thread.channel || internal ? thread.id : undefined,
    userId: auth.userId,
    countUnanswered: false,
  });
  if (!result.ok) return fail(result.error, 502);

  if (!internal && parsed.data.pause_ai !== false) {
    await db().from("threads").update({ ai_enabled: false, takeover_by_user_id: auth.userId, needs_human: false }).eq("id", thread.id);
  }
  await logActivity({
    workspaceId: auth.workspaceId,
    actorType: "user",
    userId: auth.userId,
    action: internal ? "thread.note_added" : "message.sent",
    summary: internal ? "Added an internal note" : `Replied by ${channel}`,
    entityType: "thread",
    entityId: thread.id,
  });
  return ok({ messageId: result.messageId, threadId: result.threadId });
}
