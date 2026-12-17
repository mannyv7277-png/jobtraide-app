import "server-only";
import { respondToThread } from "@/lib/agents/respond";
import { executeApproval, expireApprovals } from "@/lib/supervisor/approvals";
import { flushDueMessages, sendQueuedMessage } from "@/lib/supervisor/queue";
import { sweepCircuitBreakers } from "@/lib/agents/breaker";
import { textBackMissedCall } from "@/lib/inbound/missed-call";
import type { AppEvents } from "./events";

/**
 * Job bodies as plain functions. Inngest wraps them in steps (./functions.ts); without Inngest the
 * emit() helper calls them directly, so mock mode works with no extra services.
 */
export const handlers = {
  async "call/missed"(data: AppEvents["call/missed"]) {
    return textBackMissedCall(data);
  },
  async "message/inbound"(data: AppEvents["message/inbound"]) {
    return respondToThread({
      workspaceId: data.workspaceId,
      threadId: data.threadId,
      trigger: { type: "message/inbound", payload: { messageId: data.messageId } },
    });
  },
  async "message/queued"(data: AppEvents["message/queued"]) {
    // Inline mode can't sleep until morning; the queued-sends sweep picks it up when it's due.
    if (new Date(data.sendAt).getTime() > Date.now() + 60_000) return { deferred: true };
    return sendQueuedMessage(data.messageId);
  },
  async "approval/decided"(data: AppEvents["approval/decided"]) {
    if (data.decision !== "approve") return null;
    return executeApproval(data.workspaceId, data.approvalId);
  },
  async "lead/received"(data: AppEvents["lead/received"]) {
    if (!data.threadId) return null;
    return respondToThread({
      workspaceId: data.workspaceId,
      threadId: data.threadId,
      trigger: { type: "lead/received", payload: { source: data.source, enquiryId: data.enquiryId } },
    });
  },
};

export const cronHandlers = { flushDueMessages, expireApprovals, sweepCircuitBreakers };
