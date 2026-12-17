import "server-only";
import { respondToThread } from "@/lib/agents/respond";
import { executeApproval, expireApprovals } from "@/lib/supervisor/approvals";
import { flushDueMessages, sendQueuedMessage } from "@/lib/supervisor/queue";
import { sweepCircuitBreakers } from "@/lib/agents/breaker";
import { textBackMissedCall } from "@/lib/inbound/missed-call";
import { db } from "@/lib/supervisor/store";
import { automationEnabled, dispatchTrigger } from "@/lib/workflows/dispatch";
import { advanceRun, dueRunIds, resolveRunApproval, wakeAwaitingRuns } from "@/lib/workflows/executor";
import { runScheduledAutomations } from "@/lib/jobs/scheduled";
import { inngest, inngestEnabled } from "./client";
import type { AppEvents } from "./events";

/**
 * Job bodies as plain functions. Inngest wraps them in steps (./functions.ts); without Inngest the
 * emit() helper calls them directly, so mock mode works with no extra services.
 */

/** Hand runs to the workflow.run function, or advance them right here when Inngest is off. */
export async function startRuns(runIds: string[]) {
  if (!runIds.length) return;
  if (inngestEnabled()) {
    await inngest.send(runIds.map((runId) => ({ name: "workflow/run.requested", data: { runId } })));
    return;
  }
  for (const id of runIds) {
    try {
      await advanceRun(id);
    } catch (e) {
      console.error(`[workflow] run ${id} failed`, e);
    }
  }
}

async function hasWorkflowFor(workspaceId: string, triggerType: string) {
  const { count } = await db()
    .from("workflows")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", workspaceId)
    .eq("trigger_type", triggerType)
    .eq("status", "active");
  return (count ?? 0) > 0;
}

export const handlers = {
  async "call/missed"(data: AppEvents["call/missed"]) {
    // Workspaces provisioned before workflows existed keep the built-in text-back.
    if (!(await hasWorkflowFor(data.workspaceId, "missed_call"))) {
      return (await automationEnabled(data.workspaceId, "missed_call_text_back")) ? textBackMissedCall(data) : { skipped: "automation off" };
    }
    const r = await dispatchTrigger({ workspaceId: data.workspaceId, triggerType: "missed_call", payload: { ...data }, dedupeKey: `call:${data.callLogId}` });
    await startRuns(r.runIds);
    return r;
  },
  async "message/inbound"(data: AppEvents["message/inbound"]) {
    const { data: thread } = await db().from("threads").select("channel, contact_id").eq("id", data.threadId).maybeSingle();
    if (thread?.channel === "whatsapp" && (await hasWorkflowFor(data.workspaceId, "inbound_message"))) {
      // WhatsApp AI 24/7 is an automation: switched off, WhatsApp messages wait for a person.
      const r = await dispatchTrigger({
        workspaceId: data.workspaceId,
        triggerType: "inbound_message",
        payload: { threadId: data.threadId, contactId: thread.contact_id, messageId: data.messageId, channel: "whatsapp" },
      });
      await startRuns(r.runIds);
      return r;
    }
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
    const result = data.decision === "approve" ? await executeApproval(data.workspaceId, data.approvalId) : null;
    // With Inngest, the waiting workflow.run function picks the decision up itself.
    if (!inngestEnabled()) await startRuns(await resolveRunApproval(data.approvalId, data.decision));
    return result;
  },
  async "lead/received"(data: AppEvents["lead/received"]) {
    if (!(await hasWorkflowFor(data.workspaceId, "lead_received"))) {
      if (!data.threadId || !(await automationEnabled(data.workspaceId, "web_lead_intake"))) return null;
      return respondToThread({
        workspaceId: data.workspaceId,
        threadId: data.threadId,
        trigger: { type: "lead/received", payload: { source: data.source, enquiryId: data.enquiryId } },
      });
    }
    const r = await dispatchTrigger({
      workspaceId: data.workspaceId,
      triggerType: "lead_received",
      payload: { ...data },
      dedupeKey: `enquiry:${data.enquiryId}`,
    });
    await startRuns(r.runIds);
    return r;
  },
  async "workflow/trigger"(data: AppEvents["workflow/trigger"]) {
    const r = await dispatchTrigger(data);
    await startRuns(r.runIds);
    return r;
  },
  async "workflow/run.requested"(data: AppEvents["workflow/run.requested"]) {
    return advanceRun(data.runId);
  },
  async "workflow/event"(data: AppEvents["workflow/event"]) {
    const ids = await wakeAwaitingRuns(data.workspaceId, data.event, data.key);
    if (inngestEnabled()) {
      if (ids.length) await inngest.send(ids.map((runId) => ({ name: "workflow/wake", data: { runId } })));
    } else await startRuns(ids);
    return { woke: ids.length };
  },
  async "workflow/wake"(data: AppEvents["workflow/wake"]) {
    return advanceRun(data.runId);
  },
};

/**
 * Safety net for workflow runs: waits that are over, approvals decided or expired while the run's
 * function wasn't listening. With Inngest, only runs overdue by 10+ minutes (the function normally
 * resumes them itself).
 */
export async function resumeDueRuns(now = new Date()) {
  const grace = inngestEnabled() ? 10 * 60_000 : 0;
  const ids = await dueRunIds(new Date(now.getTime() - grace));
  const { data: stuck } = await db()
    .from("workflow_runs")
    .select("id, waiting_approval_id, approvals!workflow_runs_waiting_approval_id_fkey(status, decided_at)")
    .eq("status", "needs_approval")
    .not("waiting_approval_id", "is", null)
    .limit(100);
  for (const r of stuck ?? []) {
    const a = r.approvals as { status: string; decided_at: string | null } | null;
    if (!a || a.status === "pending") continue;
    if (a.decided_at && now.getTime() - new Date(a.decided_at).getTime() < grace) continue;
    const decision = a.status === "approved" ? "approve" : a.status === "declined" ? "decline" : "expire";
    ids.push(...(await resolveRunApproval(r.waiting_approval_id!, decision)));
  }
  for (const id of new Set(ids)) await advanceRun(id, { now }).catch((e) => console.error(`[workflow] resume ${id}`, e));
  return { resumed: ids.length };
}

export const cronHandlers = { flushDueMessages, expireApprovals, sweepCircuitBreakers, resumeDueRuns, runScheduledAutomations };
