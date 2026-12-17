import "server-only";
import { emit } from "@/inngest/emit";
import type { FullWorkspace } from "@/lib/supervisor/store";
import { cancelRunsForContact } from "./executor";
import type { TriggerType } from "./schema";

/**
 * Side effects of guarded actions that start or wake workflows. Called from the supervisor executor
 * (lazily imported) and from server actions that change records outside the guardrail.
 */
export async function fireTrigger(workspaceId: string, triggerType: TriggerType, payload: Record<string, unknown>, dedupeKey?: string) {
  return emit("workflow/trigger", { workspaceId, triggerType, payload, dedupeKey: dedupeKey ?? null });
}

export async function quoteSent(workspaceId: string, quoteId: string) {
  const { db } = await import("@/lib/supervisor/store");
  const { data } = await db().from("quotes").select("contact_id, enquiry_id").eq("id", quoteId).maybeSingle();
  await fireTrigger(workspaceId, "quote_sent", { quoteId, contactId: data?.contact_id, enquiryId: data?.enquiry_id }, `quote:${quoteId}`);
}

export async function leadQualified(workspaceId: string, enquiryId: string) {
  await emit("workflow/event", { workspaceId, event: "lead/qualified", key: enquiryId });
}

export async function nurtureStarted(workspaceId: string, contactId: string, threadId?: string) {
  await fireTrigger(workspaceId, "nurture_started", { contactId, threadId }, `nurture:${contactId}`);
}

export async function stopSequence(workspaceId: string, contactId: string, sequenceKey: string) {
  await cancelRunsForContact(workspaceId, contactId, sequenceKey);
}

/** Booked or moved: mirror to Google Calendar when the workspace connected it (live mode). */
export async function appointmentChanged(ws: FullWorkspace, appointmentId: string) {
  const { syncAppointment } = await import("@/lib/integrations/google-calendar");
  await syncAppointment(ws, appointmentId).catch((e) => console.error("[calendar] sync failed", e));
}
