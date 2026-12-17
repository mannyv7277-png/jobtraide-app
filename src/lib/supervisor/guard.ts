/**
 * executeGuardedAction — the single entry point for every outbound message and state-changing
 * action started by an agent, workflow or automation (spec 13). Runs the 7 steps in order and stops
 * at the first one that holds the action back.
 *
 * The orchestration is written against GuardDeps so the order can be unit-tested with fakes; the
 * Supabase implementation lives in ./deps.ts.
 */
import {
  checkConsent,
  checkKillSwitch,
  checkMode,
  checkMoneyEscalation,
  checkQuietHours,
  checkUnanswered,
  circuitBreakerDecision,
  type AgentSnap,
  type ContactSnap,
  type ThreadSnap,
  type WorkspaceSnap,
} from "./checks";
import type { ApprovalKind, DryRunPreview, GuardContext, GuardedAction, GuardResult, RuleSet } from "./types";

export interface ApprovalInfo {
  kind: ApprovalKind;
  rule: string;
  reason: string;
}

export type ExecResult = { ok: true; result: unknown } | { ok: false; error: string };

export interface GuardDeps {
  loadWorkspace(workspaceId: string): Promise<WorkspaceSnap | null>;
  loadRules(ws: WorkspaceSnap): Promise<RuleSet>;
  loadAgent(workspaceId: string, agentId: string): Promise<AgentSnap | null>;
  loadThread(workspaceId: string, threadId: string): Promise<ThreadSnap | null>;
  findThread(workspaceId: string, contactId: string, channel: string): Promise<ThreadSnap | null>;
  loadContact(workspaceId: string, contactId: string): Promise<ContactSnap | null>;
  /** Status of an existing message row the action wants to send (queued / pending approval). */
  loadMessageStatus(workspaceId: string, messageId: string): Promise<string | null>;
  loadApproval(workspaceId: string, approvalId: string): Promise<{ status: string; executed_at: string | null } | null>;
  agentRunStats(workspaceId: string, agentId: string, sinceIso: string): Promise<{ total: number; failed: number }>;
  /** Atomically mark an approved approval as executed. False if it already ran. */
  claimApproval(workspaceId: string, approvalId: string): Promise<boolean>;

  recordBlocked(action: GuardedAction, ctx: GuardContext, reason: string, rule: string): Promise<void>;
  flagUnansweredThread(action: GuardedAction, ctx: GuardContext, thread: ThreadSnap, reason: string): Promise<void>;
  queueMessage(action: GuardedAction, ctx: GuardContext, sendAt: Date): Promise<string | undefined>;
  createApproval(action: GuardedAction, ctx: GuardContext, info: ApprovalInfo): Promise<string>;
  warnBreaker(ctx: GuardContext, agent: AgentSnap, ratePct: number): Promise<void>;
  pauseAgentForBreaker(ctx: GuardContext, agent: AgentSnap, ratePct: number): Promise<void>;
  execute(action: GuardedAction, ctx: GuardContext): Promise<ExecResult>;
  logExecution(action: GuardedAction, ctx: GuardContext, result: ExecResult): Promise<void>;
}

function threadIdOf(action: GuardedAction): string | undefined {
  if (action.type === "send_message" || action.type === "handoff_to_human" || action.type === "handoff_to_agent") return action.threadId;
  return undefined;
}

const SENT_STATES = new Set(["sent", "delivered", "read", "cancelled"]);

export async function runGuard(action: GuardedAction, ctx: GuardContext, deps: GuardDeps): Promise<GuardResult> {
  const now = ctx.now ?? new Date();
  const ws = await deps.loadWorkspace(ctx.workspaceId);
  if (!ws) return { outcome: "blocked", reason: "Workspace not found", rule: "kill_switch" };
  const rules = await deps.loadRules(ws);
  const agent = ctx.agentId ? await deps.loadAgent(ctx.workspaceId, ctx.agentId) : null;
  if (ctx.agentId && !agent) return { outcome: "blocked", reason: "Agent not found", rule: "kill_switch" };

  let thread: ThreadSnap | null = null;
  const tid = threadIdOf(action);
  if (tid) thread = await deps.loadThread(ctx.workspaceId, tid);
  else if (action.type === "send_message") thread = await deps.findThread(ctx.workspaceId, action.contactId, action.channel);
  if (tid && !thread) return { outcome: "blocked", reason: "Thread not found", rule: "kill_switch" };
  if (action.type === "send_message" && thread && !action.threadId) action = { ...action, threadId: thread.id };

  const contact = action.type === "send_message" ? await deps.loadContact(ctx.workspaceId, action.contactId) : null;

  // Approved re-execution: the approval must be approved and not yet executed.
  let approved = false;
  if (ctx.bypassApprovalId) {
    const a = await deps.loadApproval(ctx.workspaceId, ctx.bypassApprovalId);
    if (!a || a.status !== "approved") return { outcome: "blocked", reason: "Approval is not approved", rule: "approval" };
    if (a.executed_at && !ctx.approvedFollowUp) return { outcome: "blocked", reason: "Approval already executed", rule: "approval" };
    approved = true;
  }

  // A queued / pending message that already went out (or was cancelled) is never sent twice.
  if (action.type === "send_message" && action.messageId) {
    const status = await deps.loadMessageStatus(ctx.workspaceId, action.messageId);
    if (!status) return { outcome: "blocked", reason: "Message not found", rule: "idempotency" };
    if (SENT_STATES.has(status)) return { outcome: "blocked", reason: `Message is already ${status}`, rule: "idempotency" };
  }

  const isAgentAction = !!ctx.agentId;

  // Collect what each step would decide, for dry runs.
  const evaluate = async (): Promise<
    | { kind: "blocked"; reason: string; rule: string; flagThread?: boolean }
    | { kind: "defer"; sendAt: Date }
    | { kind: "approval"; info: ApprovalInfo }
    | { kind: "breaker"; state: "warn" | "pause"; ratePct: number }
    | { kind: "go" }
  > => {
    // 1. kill switch + consent
    const kill = checkKillSwitch(action, ws, agent, thread, { isAgentAction });
    if (kill.stop) return { kind: "blocked", reason: kill.reason, rule: kill.rule };
    const consent = checkConsent(action, contact, now);
    if (consent.stop) return { kind: "blocked", reason: consent.reason, rule: consent.rule };
    // 2. quiet hours
    const quiet = checkQuietHours(action, ws, rules, contact, now);
    if (quiet.defer) return { kind: "defer", sendAt: quiet.sendAt };
    // 3. max unanswered
    const unans = checkUnanswered(action, rules, thread, agent);
    if (unans.stop) return { kind: "blocked", reason: unans.reason, rule: unans.rule, flagThread: true };
    // 4. money escalation (skipped for approved re-execution)
    if (!approved) {
      const money = checkMoneyEscalation(action, rules);
      if (money.escalate) return { kind: "approval", info: { kind: money.kind, rule: money.rule, reason: money.reason } };
    }
    // 5. circuit breaker
    if (agent && rules.circuit_breaker.enabled) {
      const since = new Date(now.getTime() - rules.circuit_breaker.window_hours * 3600_000).toISOString();
      const stats = await deps.agentRunStats(ctx.workspaceId, agent.id, since);
      const breaker = circuitBreakerDecision(stats, rules, agent, now);
      if (breaker.state !== "ok") return { kind: "breaker", state: breaker.state, ratePct: breaker.ratePct };
    }
    // 6. mode (skipped for approved re-execution)
    if (!approved) {
      const mode = checkMode(action, ws, rules, agent);
      if (mode.needsApproval) return { kind: "approval", info: { kind: mode.kind, rule: mode.rule, reason: mode.reason } };
    }
    return { kind: "go" };
  };

  let decision = await evaluate();

  // 0. dry run: report what would happen, change nothing.
  if (ctx.dryRun) {
    const preview: DryRunPreview = { action, wouldBe: "executed" };
    if (decision.kind === "blocked") Object.assign(preview, { wouldBe: "blocked", reason: decision.reason });
    if (decision.kind === "defer") Object.assign(preview, { wouldBe: "queued_quiet_hours", sendAt: decision.sendAt.toISOString() });
    if (decision.kind === "approval") Object.assign(preview, { wouldBe: "needs_approval", reason: decision.info.reason });
    if (decision.kind === "breaker" && decision.state === "pause") Object.assign(preview, { wouldBe: "blocked", reason: "Circuit breaker" });
    return { outcome: "dry_run", preview };
  }

  // Circuit breaker: the first breach warns and carries on, a continued breach pauses the agent.
  if (decision.kind === "breaker") {
    if (decision.state === "warn") {
      await deps.warnBreaker(ctx, agent!, decision.ratePct);
      // Continue with step 6 as if the breaker were fine.
      if (!approved) {
        const mode = checkMode(action, ws, rules, agent);
        decision = mode.needsApproval ? { kind: "approval", info: { kind: mode.kind, rule: mode.rule, reason: mode.reason } } : { kind: "go" };
      } else decision = { kind: "go" };
    } else {
      await deps.pauseAgentForBreaker(ctx, agent!, decision.ratePct);
      const reason = `${agent!.name} paused: errors at ${decision.ratePct}%`;
      await deps.recordBlocked(action, ctx, reason, "circuit_breaker");
      return { outcome: "blocked", reason, rule: "circuit_breaker" };
    }
  }

  switch (decision.kind) {
    case "blocked":
      if (decision.flagThread && thread) await deps.flagUnansweredThread(action, ctx, thread, decision.reason);
      await deps.recordBlocked(action, ctx, decision.reason, decision.rule);
      return { outcome: "blocked", reason: decision.reason, rule: decision.rule };
    case "defer": {
      const messageId = await deps.queueMessage(action, ctx, decision.sendAt);
      return { outcome: "queued_quiet_hours", sendAt: decision.sendAt.toISOString(), messageId };
    }
    case "approval": {
      const approvalId = await deps.createApproval(action, ctx, decision.info);
      return { outcome: "needs_approval", approvalId };
    }
  }

  // 7. execute + log. Claim the approval first so it can never run twice.
  if (approved && !ctx.approvedFollowUp) {
    const claimed = await deps.claimApproval(ctx.workspaceId, ctx.bypassApprovalId!);
    if (!claimed) return { outcome: "blocked", reason: "Approval already executed", rule: "approval" };
  }
  const result = await deps.execute(action, ctx);
  await deps.logExecution(action, ctx, result);
  if (!result.ok) return { outcome: "failed", error: result.error };
  return { outcome: "executed", result: result.result };
}
