import "server-only";
import { inngest } from "./client";
import type { AppEvents } from "./events";
import { cronHandlers, handlers } from "./handlers";

/** Spec 17, Phase 2 subset. Each body is a plain handler wrapped in a step for retries + history. */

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

export const functions = [missedCallTextBack, inboundReply, leadReceived, sendQueued, approvalExecute, queuedSweep, approvalsExpire, breakerSweep];
