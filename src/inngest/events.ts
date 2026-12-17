/** Event names and payloads (spec 17). */
export interface AppEvents {
  "call/missed": { workspaceId: string; callLogId: string; contactId: string; threadId: string; enquiryId?: string | null };
  "message/inbound": { workspaceId: string; threadId: string; messageId: string };
  "message/queued": { workspaceId: string; messageId: string; sendAt: string };
  "approval/decided": { workspaceId: string; approvalId: string; decision: "approve" | "decline" };
  "lead/received": { workspaceId: string; contactId: string; enquiryId: string; threadId?: string | null; source: string };
}

export type AppEventName = keyof AppEvents;
