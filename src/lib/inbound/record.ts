import "server-only";
import { db, ensureThread, loadAgentByKey, logActivity, preview } from "@/lib/supervisor/store";
import type { Channel } from "@/lib/supervisor/types";

const STOP_WORDS = new Set(["stop", "stopall", "unsubscribe", "cancel", "end", "quit", "revoke", "optout", "opt out"]);
const START_WORDS = new Set(["start", "unstop", "yes"]);

export function isStopKeyword(body: string) {
  return STOP_WORDS.has(
    body
      .trim()
      .toLowerCase()
      .replace(/[.!]+$/, ""),
  );
}
export function isStartKeyword(body: string) {
  return START_WORDS.has(
    body
      .trim()
      .toLowerCase()
      .replace(/[.!]+$/, ""),
  );
}

export interface InboundInput {
  workspaceId: string;
  contactId: string;
  channel: Channel;
  /** Thread channel when different from the message channel (e.g. a web form on an SMS thread). */
  threadChannel?: Channel;
  body: string;
  providerMessageId?: string | null;
  enquiryId?: string | null;
  attachments?: { path: string; mime?: string; name?: string }[];
}

export interface InboundResult {
  messageId: string;
  threadId: string;
  optedOut: boolean;
  optedIn: boolean;
  aiEnabled: boolean;
}

/** Store an inbound message: thread counters reset the unanswered count; STOP is honored at once. */
export async function recordInbound(input: InboundInput): Promise<InboundResult> {
  const lead = await loadAgentByKey(input.workspaceId, "lead_responder");
  const threadId = await ensureThread(input.workspaceId, input.contactId, input.threadChannel ?? input.channel, {
    enquiryId: input.enquiryId,
    agentId: lead?.id ?? null,
  });
  if (input.enquiryId) {
    await db().from("threads").update({ enquiry_id: input.enquiryId }).eq("id", threadId).is("enquiry_id", null);
  }
  const now = new Date().toISOString();
  const { data: msg, error } = await db()
    .from("messages")
    .insert({
      workspace_id: input.workspaceId,
      thread_id: threadId,
      contact_id: input.contactId,
      direction: "inbound",
      channel: input.channel,
      status: "delivered",
      body: input.body,
      attachments: input.attachments ?? [],
      provider_message_id: input.providerMessageId ?? null,
      sent_at: now,
      delivered_at: now,
    })
    .select("id")
    .single();
  if (error) throw new Error(`Could not store inbound message: ${error.message}`);
  await db().rpc("record_inbound", { p_thread: threadId, p_preview: preview(input.body || "(attachment)") });
  await db().from("contacts").update({ last_inbound_at: now, last_activity_at: now }).eq("id", input.contactId);

  let optedOut = false;
  let optedIn = false;
  if ((input.channel === "sms" || input.channel === "whatsapp") && isStopKeyword(input.body)) {
    optedOut = true;
    await db().from("contacts").update({ sms_opted_out_at: now }).eq("id", input.contactId);
    // Nothing queued or awaiting approval may go out after a STOP.
    await db()
      .from("messages")
      .update({ status: "cancelled", error: "Contact opted out (STOP)" })
      .eq("workspace_id", input.workspaceId)
      .eq("contact_id", input.contactId)
      .in("status", ["queued", "pending_approval"])
      .in("channel", ["sms", "whatsapp"]);
    await db()
      .from("approvals")
      .update({ status: "cancelled" })
      .eq("workspace_id", input.workspaceId)
      .eq("contact_id", input.contactId)
      .eq("status", "pending")
      .eq("kind", "send_message");
    await logActivity({
      workspaceId: input.workspaceId,
      actorType: "contact",
      action: "contact.opted_out",
      summary: "Contact texted STOP and was opted out",
      entityType: "contact",
      entityId: input.contactId,
    });
  } else if (input.channel === "sms" && isStartKeyword(input.body)) {
    const { data: c } = await db().from("contacts").select("sms_opted_out_at").eq("id", input.contactId).maybeSingle();
    if (c?.sms_opted_out_at) {
      optedIn = true;
      await db().from("contacts").update({ sms_opted_out_at: null }).eq("id", input.contactId);
      await logActivity({
        workspaceId: input.workspaceId,
        actorType: "contact",
        action: "contact.opted_in",
        summary: "Contact texted START and was opted back in",
        entityType: "contact",
        entityId: input.contactId,
      });
    }
  }

  const { data: t } = await db().from("threads").select("ai_enabled").eq("id", threadId).maybeSingle();
  return { messageId: msg.id, threadId, optedOut, optedIn, aiEnabled: !!t?.ai_enabled };
}
