/**
 * Pure guardrail checks (spec 13.1). No I/O: the guard loads snapshots and passes them in, which
 * keeps each rule unit-testable. Each check returns a decision; the guard applies the first that
 * stops the action.
 */
import { quietHoursEnd, withinWorkingHours } from "./time";
import type { ApprovalKind, GuardedAction, RuleSet, SupervisorMode, WorkingHours } from "./types";

export interface WorkspaceSnap {
  id: string;
  name: string;
  timezone: string;
  supervisor_mode: SupervisorMode;
  suspended_at: string | null;
  owner_display_name: string | null;
  quiet_hours?: { start?: string; end?: string } | null;
  settings: { allow_reply_in_quiet_hours?: boolean } & Record<string, unknown>;
}

export interface AgentSnap {
  id: string;
  key: string;
  name: string;
  enabled: boolean;
  paused_at: string | null;
  max_unanswered_messages: number;
  working_hours: WorkingHours | null;
  breaker_warned_at: string | null;
}

export interface ThreadSnap {
  id: string;
  contact_id: string;
  channel: string;
  ai_enabled: boolean;
  unanswered_outbound_count: number;
}

export interface ContactSnap {
  id: string;
  full_name: string | null;
  phone: string | null;
  email: string | null;
  do_not_contact: boolean;
  sms_consent: boolean;
  sms_opted_out_at: string | null;
  email_opted_out_at: string | null;
  last_inbound_at: string | null;
}

export type Stop = { stop: false } | { stop: true; reason: string; rule: string };
const GO: Stop = { stop: false };
const stop = (rule: string, reason: string): Stop => ({ stop: true, rule, reason });

/** Actions that reach a customer, a supplier or money. Internal writes (stage, task, notes) are not. */
export const EXTERNAL_ACTIONS = new Set<GuardedAction["type"]>([
  "send_message",
  "book_appointment",
  "reschedule_appointment",
  "apply_late_fee",
  "apply_discount",
  "send_quote",
  "purchase_order",
]);

/** Still allowed with Pause all on, or with the agent paused: they only route work to people. */
const ALLOWED_WHILE_PAUSED = new Set<GuardedAction["type"]>(["handoff_to_human", "create_task"]);

// Step 1a — kill switch / pause ------------------------------------------------------------------
export function checkKillSwitch(
  action: GuardedAction,
  ws: WorkspaceSnap,
  agent: AgentSnap | null,
  thread: ThreadSnap | null,
  opts: { isAgentAction: boolean },
): Stop {
  if (ws.suspended_at) return stop("kill_switch", "This workspace is suspended");
  const routesToPeople = ALLOWED_WHILE_PAUSED.has(action.type);
  if (ws.supervisor_mode === "paused" && !routesToPeople) return stop("pause_all", "Pause all is on, so no agent sends anything");
  if (agent && !routesToPeople) {
    if (!agent.enabled) return stop("agent_disabled", `${agent.name} is turned off`);
    if (agent.paused_at) return stop("agent_paused", `${agent.name} is paused`);
  }
  if (action.type === "send_message" && opts.isAgentAction && thread && !thread.ai_enabled) {
    return stop("human_takeover", "A person took over this conversation, so the AI stays quiet");
  }
  return GO;
}

// Step 1b — consent (spec 13.3) ------------------------------------------------------------------
const DAY_MS = 24 * 3600_000;

export function checkConsent(action: GuardedAction, contact: ContactSnap | null, now: Date): Stop {
  if (action.type !== "send_message") return GO;
  if (action.channel === "internal") return GO;
  if (!contact) return stop("consent", "Contact not found");
  if (contact.do_not_contact) return stop("consent", `${contact.full_name ?? "This contact"} asked not to be contacted`);

  const meta = action.metadata ?? {};
  if (action.channel === "sms" || action.channel === "whatsapp") {
    if (!contact.phone) return stop("consent", "No phone number on file");
    if (contact.sms_opted_out_at) return stop("consent", `${contact.full_name ?? "This contact"} opted out (STOP)`);
  }
  if (action.channel === "sms") {
    if (meta.marketing && !contact.sms_consent) return stop("consent", "Marketing texts need explicit SMS consent");
    if (!contact.sms_consent && !contact.last_inbound_at) return stop("consent", "No SMS consent, and they haven't contacted us first");
  }
  if (action.channel === "whatsapp") {
    const last = contact.last_inbound_at ? new Date(contact.last_inbound_at).getTime() : 0;
    if (now.getTime() - last > DAY_MS && !meta.whatsapp_template) {
      return stop("consent", "Outside WhatsApp's 24-hour window, which needs an approved template");
    }
  }
  if (action.channel === "email") {
    if (!contact.email) return stop("consent", "No email address on file");
    if (contact.email_opted_out_at) return stop("consent", `${contact.full_name ?? "This contact"} unsubscribed from email`);
  }
  return GO;
}

// Step 2 — quiet hours ---------------------------------------------------------------------------
export type QuietDecision = { defer: false } | { defer: true; sendAt: Date };

export function checkQuietHours(action: GuardedAction, ws: WorkspaceSnap, rules: RuleSet, contact: ContactSnap | null, now: Date): QuietDecision {
  if (action.type !== "send_message" || action.channel === "internal") return { defer: false };
  if (!rules.quiet_hours.enabled) return { defer: false };
  const end = quietHoursEnd(now, ws.timezone, rules.quiet_hours.start, rules.quiet_hours.end);
  if (!end) return { defer: false };
  // A quick reply to something the customer just sent may go out, if the workspace allows it.
  if (action.transactional && ws.settings.allow_reply_in_quiet_hours === true && contact?.last_inbound_at) {
    if (now.getTime() - new Date(contact.last_inbound_at).getTime() <= 15 * 60_000) return { defer: false };
  }
  return { defer: true, sendAt: end };
}

// Step 3 — max unanswered ------------------------------------------------------------------------
export function unansweredLimit(rules: RuleSet, agent: AgentSnap | null): number {
  const agentMax = agent?.max_unanswered_messages && agent.max_unanswered_messages > 0 ? agent.max_unanswered_messages : Infinity;
  return Math.min(rules.max_unanswered.max, agentMax);
}

export function checkUnanswered(action: GuardedAction, rules: RuleSet, thread: ThreadSnap | null, agent: AgentSnap | null): Stop {
  if (action.type !== "send_message" || action.channel === "internal") return GO;
  if (!rules.max_unanswered.enabled || !thread) return GO;
  const max = unansweredLimit(rules, agent);
  if (thread.unanswered_outbound_count >= max) {
    return stop("max_unanswered", `${max} messages in a row without a reply, so the AI stopped and flagged it for a call`);
  }
  return GO;
}

// Step 4 — money escalation ----------------------------------------------------------------------
export type Escalation = { escalate: false } | { escalate: true; kind: ApprovalKind; rule: string; reason: string };

export function checkMoneyEscalation(action: GuardedAction, rules: RuleSet): Escalation {
  // Discounts, late fees and purchase orders ALWAYS need the owner, whatever the rule toggles say
  // (spec 12.3: propose_discount / propose_late_fee "always becomes approval").
  switch (action.type) {
    case "apply_discount":
      return { escalate: true, kind: "discount", rule: "ask_discount_late_fee", reason: "Discounts always need your OK" };
    case "apply_late_fee":
      return { escalate: true, kind: "late_fee", rule: "ask_discount_late_fee", reason: "Late fees always need your OK" };
    case "purchase_order":
      return { escalate: true, kind: "purchase_order", rule: "ask_discount_late_fee", reason: "Orders always need your OK" };
    case "request_approval":
      return { escalate: true, kind: action.kind, rule: "agent_request", reason: "The agent asked for your OK" };
    case "send_message":
      if (action.metadata?.money_related && (rules.price_talk_handoff.enabled || rules.ask_discount_late_fee.enabled)) {
        return { escalate: true, kind: "price_change", rule: "price_talk_handoff", reason: "The message talks about price" };
      }
      return { escalate: false };
    default:
      return { escalate: false };
  }
}

// Step 5 — circuit breaker -----------------------------------------------------------------------
export type BreakerDecision = { state: "ok" } | { state: "warn" | "pause"; ratePct: number };

export function circuitBreakerDecision(
  stats: { total: number; failed: number },
  rules: RuleSet,
  agent: AgentSnap | null,
  now: Date,
): BreakerDecision {
  const cb = rules.circuit_breaker;
  if (!cb.enabled || !agent) return { state: "ok" };
  if (stats.total < cb.min_runs || stats.total === 0) return { state: "ok" };
  const ratePct = (stats.failed / stats.total) * 100;
  if (ratePct <= cb.threshold_pct) return { state: "ok" };
  const warnedAt = agent.breaker_warned_at ? new Date(agent.breaker_warned_at).getTime() : 0;
  const warnedInWindow = warnedAt > 0 && now.getTime() - warnedAt < cb.window_hours * 3600_000;
  return { state: warnedInWindow ? "pause" : "warn", ratePct: Math.round(ratePct * 10) / 10 };
}

// Step 6 — supervisor mode -----------------------------------------------------------------------
export type ModeDecision = { needsApproval: false } | { needsApproval: true; kind: ApprovalKind; rule: string; reason: string };

function approvalKindFor(action: GuardedAction): ApprovalKind {
  switch (action.type) {
    case "send_message":
      return "send_message";
    case "reschedule_appointment":
      return "reschedule";
    case "apply_discount":
      return "discount";
    case "apply_late_fee":
      return "late_fee";
    case "purchase_order":
      return "purchase_order";
    default:
      return "other";
  }
}

export function checkMode(action: GuardedAction, ws: WorkspaceSnap, rules: RuleSet, agent: AgentSnap | null): ModeDecision {
  if (!EXTERNAL_ACTIONS.has(action.type)) return { needsApproval: false };
  if (ws.supervisor_mode === "ask_before_sending") {
    return { needsApproval: true, kind: approvalKindFor(action), rule: "ask_before_sending", reason: "Ask before sending is on" };
  }
  if (action.type === "book_appointment") {
    if (!rules.book_without_asking.enabled) {
      return { needsApproval: true, kind: "other", rule: "book_without_asking", reason: "Bookings need your OK" };
    }
    if (rules.book_without_asking.working_hours_only && !withinWorkingHours(new Date(action.startsAt), ws.timezone, agent?.working_hours)) {
      return { needsApproval: true, kind: "other", rule: "book_without_asking", reason: "That time is outside working hours" };
    }
  }
  return { needsApproval: false };
}
