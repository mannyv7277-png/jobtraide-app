import type { TriggerType } from "@/lib/workflows/schema";

/** Event names and payloads (spec 17). */
export interface AppEvents {
  "call/missed": { workspaceId: string; callLogId: string; contactId: string; threadId: string; enquiryId?: string | null };
  "message/inbound": { workspaceId: string; threadId: string; messageId: string };
  "message/queued": { workspaceId: string; messageId: string; sendAt: string };
  "approval/decided": { workspaceId: string; approvalId: string; decision: "approve" | "decline" };
  "lead/received": { workspaceId: string; contactId: string; enquiryId: string; threadId?: string | null; source: string };
  /** workflow.dispatch: start matching workflows. */
  "workflow/trigger": { workspaceId: string; triggerType: TriggerType; payload: Record<string, unknown>; dedupeKey?: string | null };
  /** workflow.run: advance one run (waits and approvals inside). */
  "workflow/run.requested": { runId: string };
  /** Something parked runs may be waiting for (e.g. lead/qualified for an enquiry). */
  "workflow/event": { workspaceId: string; event: string; key: string };
  /** Wake one parked run early. */
  "workflow/wake": { runId: string };
}

export type AppEventName = keyof AppEvents;
