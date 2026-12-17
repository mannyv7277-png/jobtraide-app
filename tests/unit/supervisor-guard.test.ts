import { describe, expect, it } from "vitest";
import type { AgentSnap, ContactSnap, ThreadSnap, WorkspaceSnap } from "@/lib/supervisor/checks";
import { runGuard, type GuardDeps } from "@/lib/supervisor/guard";
import { parseRules } from "@/lib/supervisor/rules";
import type { GuardedAction } from "@/lib/supervisor/types";

/** In-memory GuardDeps that records every side effect, to test the 7-step order. */
function fakeDeps(state: {
  ws?: Partial<WorkspaceSnap>;
  agent?: Partial<AgentSnap>;
  thread?: Partial<ThreadSnap>;
  contact?: Partial<ContactSnap>;
  stats?: { total: number; failed: number };
  approval?: { status: string; executed_at: string | null };
  rules?: Parameters<typeof parseRules>[0];
}) {
  const calls: string[] = [];
  let claimed = false;
  const deps: GuardDeps = {
    loadWorkspace: async () => ({
      id: "w1",
      name: "Co",
      timezone: "America/Los_Angeles",
      supervisor_mode: "autopilot",
      suspended_at: null,
      owner_display_name: null,
      settings: {},
      ...state.ws,
    }),
    loadRules: async () => parseRules(state.rules ?? [{ key: "quiet_hours", enabled: false, config: {} }]),
    loadAgent: async () => ({
      id: "a1",
      key: "lead_responder",
      name: "Lead Responder",
      enabled: true,
      paused_at: null,
      max_unanswered_messages: 3,
      working_hours: null,
      breaker_warned_at: null,
      ...state.agent,
    }),
    loadThread: async () => ({ id: "t1", contact_id: "c1", channel: "sms", ai_enabled: true, unanswered_outbound_count: 0, ...state.thread }),
    findThread: async () => ({ id: "t1", contact_id: "c1", channel: "sms", ai_enabled: true, unanswered_outbound_count: 0, ...state.thread }),
    loadContact: async () => ({
      id: "c1",
      full_name: "Pat",
      phone: "+14155550123",
      email: null,
      do_not_contact: false,
      sms_consent: true,
      sms_opted_out_at: null,
      email_opted_out_at: null,
      last_inbound_at: null,
      ...state.contact,
    }),
    loadMessageStatus: async () => "queued",
    loadApproval: async () => state.approval ?? null,
    agentRunStats: async () => state.stats ?? { total: 0, failed: 0 },
    claimApproval: async () => {
      calls.push("claim");
      if (claimed) return false;
      claimed = true;
      return true;
    },
    recordBlocked: async (_a, _c, _r, rule) => void calls.push(`blocked:${rule}`),
    flagUnansweredThread: async () => void calls.push("flag"),
    queueMessage: async () => (calls.push("queue"), "m1"),
    createApproval: async (_a, _c, info) => (calls.push(`approval:${info.kind}`), "ap1"),
    warnBreaker: async () => void calls.push("warn"),
    pauseAgentForBreaker: async () => void calls.push("pause"),
    execute: async () => (calls.push("execute"), { ok: true, result: { sent: true } }),
    logExecution: async () => void calls.push("log"),
  };
  return { deps, calls };
}

const sms: GuardedAction = { type: "send_message", channel: "sms", contactId: "c1", threadId: "t1", body: "Hi there" };
const ctx = { workspaceId: "w1", agentId: "a1", now: new Date("2027-01-15T18:00:00Z") };

describe("runGuard order", () => {
  it("executes and logs a clean send on autopilot", async () => {
    const { deps, calls } = fakeDeps({});
    expect((await runGuard(sms, ctx, deps)).outcome).toBe("executed");
    expect(calls).toEqual(["execute", "log"]);
  });

  it("Pause all wins over everything else", async () => {
    const { deps, calls } = fakeDeps({ ws: { supervisor_mode: "paused" }, thread: { unanswered_outbound_count: 9 } });
    expect(await runGuard(sms, ctx, deps)).toMatchObject({ outcome: "blocked", rule: "pause_all" });
    expect(calls).toEqual(["blocked:pause_all"]);
  });

  it("quiet hours defer before the unanswered limit is checked", async () => {
    const { deps, calls } = fakeDeps({ rules: [], thread: { unanswered_outbound_count: 9 } });
    const r = await runGuard(sms, { ...ctx, now: new Date("2027-01-15T06:30:00Z") }, deps);
    expect(r).toMatchObject({ outcome: "queued_quiet_hours", sendAt: "2027-01-15T16:00:00.000Z" });
    expect(calls).toEqual(["queue"]);
  });

  it("the unanswered limit blocks and flags the thread", async () => {
    const { deps, calls } = fakeDeps({ thread: { unanswered_outbound_count: 3 } });
    expect(await runGuard(sms, ctx, deps)).toMatchObject({ outcome: "blocked", rule: "max_unanswered" });
    expect(calls).toEqual(["flag", "blocked:max_unanswered"]);
  });

  it("discounts become approvals even on autopilot", async () => {
    const { deps, calls } = fakeDeps({});
    const r = await runGuard({ type: "apply_discount", quoteId: "q1", discountPct: 10 }, ctx, deps);
    expect(r).toEqual({ outcome: "needs_approval", approvalId: "ap1" });
    expect(calls).toEqual(["approval:discount"]);
  });

  it("ask before sending makes every send an approval", async () => {
    const { deps, calls } = fakeDeps({ ws: { supervisor_mode: "ask_before_sending" } });
    expect((await runGuard(sms, ctx, deps)).outcome).toBe("needs_approval");
    expect(calls).toEqual(["approval:send_message"]);
  });

  it("circuit breaker warns and continues, then pauses", async () => {
    const warn = fakeDeps({ stats: { total: 50, failed: 10 } });
    expect((await runGuard(sms, ctx, warn.deps)).outcome).toBe("executed");
    expect(warn.calls).toEqual(["warn", "execute", "log"]);

    const pause = fakeDeps({ stats: { total: 50, failed: 10 }, agent: { breaker_warned_at: "2027-01-15T12:00:00Z" } });
    expect(await runGuard(sms, ctx, pause.deps)).toMatchObject({ outcome: "blocked", rule: "circuit_breaker" });
    expect(pause.calls).toEqual(["pause", "blocked:circuit_breaker"]);
  });

  it("an approved action runs exactly once", async () => {
    const { deps, calls } = fakeDeps({ ws: { supervisor_mode: "ask_before_sending" }, approval: { status: "approved", executed_at: null } });
    const approvedCtx = { ...ctx, bypassApprovalId: "ap1" };
    expect((await runGuard(sms, approvedCtx, deps)).outcome).toBe("executed");
    expect(await runGuard(sms, approvedCtx, deps)).toMatchObject({ outcome: "blocked", reason: "Approval already executed" });
    expect(calls.filter((c) => c === "execute")).toHaveLength(1);
  });

  it("refuses to run an approval that is not approved", async () => {
    const { deps } = fakeDeps({ approval: { status: "pending", executed_at: null } });
    expect(await runGuard(sms, { ...ctx, bypassApprovalId: "ap1" }, deps)).toMatchObject({ outcome: "blocked", rule: "approval" });
  });

  it("dry run reports and changes nothing", async () => {
    const { deps, calls } = fakeDeps({ ws: { supervisor_mode: "ask_before_sending" } });
    const r = await runGuard(sms, { ...ctx, dryRun: true }, deps);
    expect(r).toMatchObject({ outcome: "dry_run", preview: { wouldBe: "needs_approval" } });
    expect(calls).toEqual([]);
  });

  it("human takeover stops agent replies", async () => {
    const { deps } = fakeDeps({ thread: { ai_enabled: false } });
    expect(await runGuard(sms, ctx, deps)).toMatchObject({ outcome: "blocked", rule: "human_takeover" });
  });
});
