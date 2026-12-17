import "server-only";
import { inngest } from "./client";
import type { AppEvents } from "./events";
import { cronHandlers, handlers } from "./handlers";
import { advanceRun, resolveRunApproval } from "@/lib/workflows/executor";

/** Spec 17. Each body is a plain handler wrapped in a step for retries + history. */

const missedCallTextBack = inngest.createFunction(
  { id: "missed-call-text-back", triggers: [{ event: "call/missed" }], retries: 2, concurrency: { key: "event.data.contactId", limit: 1 } },
  async ({ event, step }) => step.run("text-back-and-start-lead-responder", () => handlers["call/missed"](event.data as AppEvents["call/missed"])),
);

const inboundReply = inngest.createFunction(
  {
    id: "message-inbound-reply",
    triggers: [{ event: "message/inbound" }],
    retries: 2,
    // One agent turn per thread at a time; a burst of texts gets one considered reply.
    concurrency: { key: "event.data.threadId", limit: 1 },
    debounce: { key: "event.data.threadId", period: "5s" },
  },
  async ({ event, step }) => step.run("agent-turn", () => handlers["message/inbound"](event.data as AppEvents["message/inbound"])),
);

const leadReceived = inngest.createFunction({ id: "lead-received", triggers: [{ event: "lead/received" }], retries: 2 }, async ({ event, step }) =>
  step.run("lead-responder", () => handlers["lead/received"](event.data as AppEvents["lead/received"])),
);

const sendQueued = inngest.createFunction({ id: "message-send-queued", triggers: [{ event: "message/queued" }], retries: 3 }, async ({ event, step }) => {
  const data = event.data as AppEvents["message/queued"];
  await step.sleepUntil("wait-for-quiet-hours-to-end", new Date(data.sendAt));
  return step.run("send", () => handlers["message/queued"]({ ...data, sendAt: new Date().toISOString() }));
});

const approvalExecute = inngest.createFunction(
  { id: "approval-execute", triggers: [{ event: "approval/decided" }], retries: 2, concurrency: { key: "event.data.approvalId", limit: 1 } },
  async ({ event, step }) => step.run("execute-once", () => handlers["approval/decided"](event.data as AppEvents["approval/decided"])),
);

const queuedSweep = inngest.createFunction({ id: "queued-messages-sweep", triggers: [{ cron: "*/5 * * * *" }] }, async ({ step }) =>
  step.run("flush-due", () => cronHandlers.flushDueMessages()),
);

const approvalsExpire = inngest.createFunction({ id: "approvals-expire", triggers: [{ cron: "15 3 * * *" }] }, async ({ step }) =>
  step.run("expire", () => cronHandlers.expireApprovals()),
);

const breakerSweep = inngest.createFunction({ id: "agent-circuit-breaker-sweep", triggers: [{ cron: "*/15 * * * *" }] }, async ({ step }) =>
  step.run("sweep", () => cronHandlers.sweepCircuitBreakers()),
);

// Workflows (spec 14.3) ------------------------------------------------------------------------------

const workflowDispatch = inngest.createFunction({ id: "workflow-dispatch", triggers: [{ event: "workflow/trigger" }], retries: 2 }, async ({ event, step }) =>
  step.run("start-matching-workflows", () => handlers["workflow/trigger"](event.data as AppEvents["workflow/trigger"])),
);

const workflowEvent = inngest.createFunction({ id: "workflow-event", triggers: [{ event: "workflow/event" }], retries: 2 }, async ({ event, step }) =>
  step.run("wake-waiting-runs", () => handlers["workflow/event"](event.data as AppEvents["workflow/event"])),
);

/**
 * workflow.run: advance the run; at a Wait sleep until it's due (or a workflow/wake arrives), at an
 * approval wait for approval/decided (7 days), then continue. Run state lives in the database, so a
 * step retry or the sweep can never run a node twice.
 */
const workflowRun = inngest.createFunction(
  { id: "workflow-run", triggers: [{ event: "workflow/run.requested" }], retries: 2, concurrency: { key: "event.data.runId", limit: 1 } },
  async ({ event, step }) => {
    const { runId } = event.data as AppEvents["workflow/run.requested"];
    for (let i = 0; i < 100; i++) {
      const res = await step.run(`advance-${i}`, () => advanceRun(runId));
      if (res.state === "done" || res.state === "busy") return res;
      if (res.state === "waiting") {
        await step.waitForEvent(`wait-${i}`, { event: "workflow/wake", if: `async.data.runId == '${runId}'`, timeout: new Date(res.resumeAt) });
        continue;
      }
      const decided = await step.waitForEvent(`approval-${i}`, {
        event: "approval/decided",
        if: `async.data.approvalId == '${res.approvalId}'`,
        timeout: "7d",
      });
      await step.run(`record-decision-${i}`, () =>
        resolveRunApproval(res.approvalId, decided ? (decided.data as AppEvents["approval/decided"]).decision : "expire"),
      );
    }
    return { state: "too_many_iterations" };
  },
);

const workflowSweep = inngest.createFunction({ id: "workflow-resume-sweep", triggers: [{ cron: "*/5 * * * *" }] }, async ({ step }) =>
  step.run("resume-due", () => cronHandlers.resumeDueRuns()),
);

/** Spec 17 timezone rule: one hourly UTC cron; each run picks workspaces by their local hour. */
const scheduledAutomations = inngest.createFunction({ id: "scheduled-automations-hourly", triggers: [{ cron: "2 * * * *" }] }, async ({ step }) =>
  step.run("run-local-hour-jobs", () => cronHandlers.runScheduledAutomations()),
);

export const functions = [
  missedCallTextBack,
  inboundReply,
  leadReceived,
  sendQueued,
  approvalExecute,
  queuedSweep,
  approvalsExpire,
  breakerSweep,
  workflowDispatch,
  workflowEvent,
  workflowRun,
  workflowSweep,
  scheduledAutomations,
];
