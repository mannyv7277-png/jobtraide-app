import "server-only";
import type { AppEvents } from "@/inngest/events";
import { normalizePhone } from "@/lib/channels/phone";
import { executeGuardedAction } from "@/lib/supervisor";
import { db, ensureThread, loadAgentByKey, loadWorkspace, logActivity, logDecision } from "@/lib/supervisor/store";
import { ensureOpenEnquiry, findOrCreateContact } from "./contacts";

export const MISSED_STATUSES = new Set(["no-answer", "busy", "failed", "canceled"]);

export const DEFAULT_TEXT_BACK = "Sorry we missed your call! This is {company}. How can we help with your project?";

/**
 * A call ended without being answered (status callback, spec 15.2): mark it missed, make sure there
 * is a contact, enquiry and SMS thread, and start the text-back job.
 */
export async function recordMissedCall(input: {
  workspaceId: string;
  from: string;
  to: string;
  callSid: string;
  status: string;
  durationSeconds?: number | null;
}) {
  const from = normalizePhone(input.from);
  if (!from) throw new Error("Missed call without a caller number");
  const contact = await findOrCreateContact({ workspaceId: input.workspaceId, phone: from, source: "missed_call", channel: "sms" });
  const enquiry = await ensureOpenEnquiry(input.workspaceId, contact.id, "Missed call");
  const lead = await loadAgentByKey(input.workspaceId, "lead_responder");
  const threadId = await ensureThread(input.workspaceId, contact.id, "sms", { enquiryId: enquiry.id, agentId: lead?.id ?? null, statusLabel: "New lead" });

  const { data: existing } = await db().from("call_logs").select("id").eq("twilio_call_sid", input.callSid).maybeSingle();
  let callLogId = existing?.id;
  const row = {
    workspace_id: input.workspaceId,
    contact_id: contact.id,
    direction: "inbound" as const,
    from_number: from,
    to_number: normalizePhone(input.to) ?? input.to,
    twilio_call_sid: input.callSid,
    status: input.status,
    missed: true,
    duration_seconds: input.durationSeconds ?? null,
  };
  if (callLogId) await db().from("call_logs").update(row).eq("id", callLogId);
  else {
    const { data, error } = await db().from("call_logs").insert(row).select("id").single();
    if (error) throw new Error(error.message);
    callLogId = data.id;
  }

  await logActivity({
    workspaceId: input.workspaceId,
    actorType: "contact",
    action: "call.missed",
    summary: `Missed call from ${contact.fullName ?? from}`,
    entityType: "call_log",
    entityId: callLogId,
  });
  const data: AppEvents["call/missed"] = { workspaceId: input.workspaceId, callLogId, contactId: contact.id, threadId, enquiryId: enquiry.id };
  return { ...data, contactCreated: contact.created };
}

/** Job body: guarded text-back from the Lead Responder, which then owns the conversation. */
export async function textBackMissedCall(data: AppEvents["call/missed"]) {
  const ws = await loadWorkspace(data.workspaceId);
  if (!ws) return null;
  const { data: call } = await db().from("call_logs").select("text_back_sent_at").eq("id", data.callLogId).maybeSingle();
  if (call?.text_back_sent_at) return { skipped: "already texted back" };

  const lead = await loadAgentByKey(data.workspaceId, "lead_responder");
  const template =
    typeof ws.settings.missed_call_text_back === "string" && ws.settings.missed_call_text_back ? ws.settings.missed_call_text_back : DEFAULT_TEXT_BACK;
  const body = template.replace(/\{company\}/g, ws.name);

  const result = await executeGuardedAction(
    {
      type: "send_message",
      channel: "sms",
      contactId: data.contactId,
      threadId: data.threadId,
      body,
      transactional: true,
      metadata: { text_back_call_id: data.callLogId },
    },
    { workspaceId: data.workspaceId, agentId: lead?.id, source: "agent" },
  );

  if (lead) {
    const { data: c } = await db().from("contacts").select("full_name, phone").eq("id", data.contactId).maybeSingle();
    const who = c?.full_name ?? c?.phone ?? "a caller";
    await db()
      .from("agents")
      .update({ status: result.outcome === "needs_approval" ? "needs_you" : "working", current_task: `Qualifying ${who} · missed call` })
      .eq("id", lead.id);
    await db().from("threads").update({ assigned_agent_id: lead.id }).eq("id", data.threadId);
    if (data.enquiryId) await db().from("enquiries").update({ assigned_agent_id: lead.id }).eq("id", data.enquiryId);
    await logDecision({
      workspaceId: data.workspaceId,
      agentId: lead.id,
      kind: "routed",
      title: "Gave the Lead Responder a missed call",
      detail: `${who} · ${result.outcome.replace(/_/g, " ")}`,
    });
  }
  return result;
}
