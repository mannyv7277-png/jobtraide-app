import { describe, expect, it } from "vitest";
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
} from "@/lib/supervisor/checks";
import { parseRules } from "@/lib/supervisor/rules";
import { inWindow, quietHoursEnd, toMinutes, withinWorkingHours } from "@/lib/supervisor/time";
import type { GuardedAction } from "@/lib/supervisor/types";

const ws = (over: Partial<WorkspaceSnap> = {}): WorkspaceSnap => ({
  id: "w1",
  name: "Test Co",
  timezone: "America/Los_Angeles",
  supervisor_mode: "autopilot",
  suspended_at: null,
  owner_display_name: "Sam",
  settings: {},
  ...over,
});
const agent = (over: Partial<AgentSnap> = {}): AgentSnap => ({
  id: "a1",
  key: "lead_responder",
  name: "Lead Responder",
  enabled: true,
  paused_at: null,
  max_unanswered_messages: 3,
  working_hours: { mode: "24_7" },
  breaker_warned_at: null,
  ...over,
});
const thread = (over: Partial<ThreadSnap> = {}): ThreadSnap => ({
  id: "t1",
  contact_id: "c1",
  channel: "sms",
  ai_enabled: true,
  unanswered_outbound_count: 0,
  ...over,
});
const contact = (over: Partial<ContactSnap> = {}): ContactSnap => ({
  id: "c1",
  full_name: "Pat",
  phone: "+14155550123",
  email: "pat@example.com",
  do_not_contact: false,
  sms_consent: true,
  sms_opted_out_at: null,
  email_opted_out_at: null,
  last_inbound_at: null,
  ...over,
});
const sms = (over: Partial<Extract<GuardedAction, { type: "send_message" }>> = {}): GuardedAction => ({
  type: "send_message",
  channel: "sms",
  contactId: "c1",
  body: "Hi",
  ...over,
});
const rules = parseRules([]);

describe("time helpers", () => {
  it("parses HH:mm", () => {
    expect(toMinutes("08:30")).toBe(510);
    expect(toMinutes("bad")).toBe(0);
  });
  it("handles windows that wrap midnight", () => {
    expect(inWindow(toMinutes("22:00"), "21:00", "08:00")).toBe(true);
    expect(inWindow(toMinutes("07:59"), "21:00", "08:00")).toBe(true);
    expect(inWindow(toMinutes("08:00"), "21:00", "08:00")).toBe(false);
    expect(inWindow(toMinutes("12:00"), "09:00", "17:00")).toBe(true);
    expect(inWindow(600, "09:00", "09:00")).toBe(false);
  });
  it("defers to the next local morning in the workspace timezone", () => {
    // 22:30 PST on Jan 14 2027 = 06:30Z Jan 15. Quiet hours end 08:00 PST Jan 15 = 16:00Z.
    const end = quietHoursEnd(new Date("2027-01-15T06:30:00Z"), "America/Los_Angeles", "21:00", "08:00");
    expect(end?.toISOString()).toBe("2027-01-15T16:00:00.000Z");
    // 02:00 local: same-day 08:00.
    const early = quietHoursEnd(new Date("2027-01-15T10:00:00Z"), "America/Los_Angeles", "21:00", "08:00");
    expect(early?.toISOString()).toBe("2027-01-15T16:00:00.000Z");
    // Midday is not quiet.
    expect(quietHoursEnd(new Date("2027-01-15T20:00:00Z"), "America/Los_Angeles", "21:00", "08:00")).toBeNull();
  });
  it("uses the workspace timezone, not the server's", () => {
    // 06:30Z is 22:30 in LA (quiet) but 23:30 in Phoenix (also quiet) and 06:30 in London (quiet too) — pick 17:00Z:
    // 09:00 LA (not quiet), 17:00 London (not quiet), 02:00 Tokyo (quiet).
    const at = new Date("2027-01-15T17:00:00Z");
    expect(quietHoursEnd(at, "America/Los_Angeles", "21:00", "08:00")).toBeNull();
    expect(quietHoursEnd(at, "Asia/Tokyo", "21:00", "08:00")?.toISOString()).toBe("2027-01-15T23:00:00.000Z");
  });
  it("checks business working hours", () => {
    const tz = "America/Los_Angeles";
    expect(withinWorkingHours(new Date("2027-01-15T18:00:00Z"), tz, { mode: "business" })).toBe(true); // Fri 10:00
    expect(withinWorkingHours(new Date("2027-01-16T18:00:00Z"), tz, { mode: "business" })).toBe(false); // Sat
    expect(withinWorkingHours(new Date("2027-01-16T18:00:00Z"), tz, { mode: "24_7" })).toBe(true);
  });
});

describe("parseRules", () => {
  it("treats missing rules as enabled with defaults", () => {
    expect(rules.quiet_hours).toEqual({ enabled: true, start: "21:00", end: "08:00" });
    expect(rules.max_unanswered).toEqual({ enabled: true, max: 3 });
    expect(rules.circuit_breaker.threshold_pct).toBe(5);
  });
  it("reads config and falls back to workspace quiet hours", () => {
    const r = parseRules(
      [
        { key: "max_unanswered", enabled: true, config: { max: 5 } },
        { key: "quiet_hours", enabled: false, config: {} },
      ],
      { start: "20:00", end: "07:00" },
    );
    expect(r.max_unanswered.max).toBe(5);
    expect(r.quiet_hours).toEqual({ enabled: false, start: "20:00", end: "07:00" });
  });
});

describe("step 1: kill switch and consent", () => {
  it("Pause all blocks agent sends but still lets work route to people", () => {
    const paused = ws({ supervisor_mode: "paused" });
    expect(checkKillSwitch(sms(), paused, agent(), thread(), { isAgentAction: true }).stop).toBe(true);
    expect(
      checkKillSwitch({ type: "handoff_to_human", threadId: "t1", reason: "x" } as GuardedAction, paused, agent(), thread(), { isAgentAction: true }).stop,
    ).toBe(false);
  });
  it("a paused or disabled agent cannot send", () => {
    expect(checkKillSwitch(sms(), ws(), agent({ paused_at: "2027-01-01T00:00:00Z" }), thread(), { isAgentAction: true })).toMatchObject({
      rule: "agent_paused",
    });
    expect(checkKillSwitch(sms(), ws(), agent({ enabled: false }), thread(), { isAgentAction: true })).toMatchObject({ rule: "agent_disabled" });
  });
  it("human takeover silences the AI but not people", () => {
    const t = thread({ ai_enabled: false });
    expect(checkKillSwitch(sms(), ws(), agent(), t, { isAgentAction: true })).toMatchObject({ rule: "human_takeover" });
    expect(checkKillSwitch(sms(), ws(), null, t, { isAgentAction: false }).stop).toBe(false);
  });
  it("a suspended workspace blocks everything", () => {
    expect(checkKillSwitch(sms(), ws({ suspended_at: "2027-01-01" }), null, null, { isAgentAction: false }).stop).toBe(true);
  });
  const now = new Date("2027-01-15T18:00:00Z");
  it("respects STOP, do-not-contact and missing consent", () => {
    expect(checkConsent(sms(), contact({ sms_opted_out_at: "2027-01-01" }), now).stop).toBe(true);
    expect(checkConsent(sms(), contact({ do_not_contact: true }), now).stop).toBe(true);
    expect(checkConsent(sms(), contact({ sms_consent: false }), now).stop).toBe(true);
    // They texted us first: a reply is fine without stored consent.
    expect(checkConsent(sms(), contact({ sms_consent: false, last_inbound_at: "2027-01-15T17:00:00Z" }), now).stop).toBe(false);
    expect(checkConsent(sms({ metadata: { marketing: true } }), contact({ sms_consent: false, last_inbound_at: "2027-01-15T17:00:00Z" }), now).stop).toBe(true);
  });
  it("enforces WhatsApp's 24-hour window", () => {
    const wa = sms({ channel: "whatsapp" });
    expect(checkConsent(wa, contact({ last_inbound_at: "2027-01-14T17:00:00Z" }), now).stop).toBe(true);
    expect(checkConsent(wa, contact({ last_inbound_at: "2027-01-15T10:00:00Z" }), now).stop).toBe(false);
    expect(checkConsent(sms({ channel: "whatsapp", metadata: { whatsapp_template: "hello" } }), contact(), now).stop).toBe(false);
  });
});

describe("step 2: quiet hours", () => {
  it("defers sends during quiet hours", () => {
    const d = checkQuietHours(sms(), ws(), rules, contact(), new Date("2027-01-15T06:30:00Z"));
    expect(d).toEqual({ defer: true, sendAt: new Date("2027-01-15T16:00:00Z") });
  });
  it("allows a quick transactional reply only when the workspace opts in", () => {
    const now = new Date("2027-01-15T06:30:00Z");
    const c = contact({ last_inbound_at: "2027-01-15T06:25:00Z" });
    expect(checkQuietHours(sms({ transactional: true }), ws(), rules, c, now).defer).toBe(true);
    expect(checkQuietHours(sms({ transactional: true }), ws({ settings: { allow_reply_in_quiet_hours: true } }), rules, c, now).defer).toBe(false);
  });
  it("does not touch internal notes", () => {
    expect(checkQuietHours(sms({ channel: "internal" }), ws(), rules, contact(), new Date("2027-01-15T06:30:00Z")).defer).toBe(false);
  });
});

describe("step 3: max unanswered", () => {
  it("blocks the 4th unanswered outbound", () => {
    expect(checkUnanswered(sms(), rules, thread({ unanswered_outbound_count: 2 }), agent()).stop).toBe(false);
    expect(checkUnanswered(sms(), rules, thread({ unanswered_outbound_count: 3 }), agent())).toMatchObject({ stop: true, rule: "max_unanswered" });
  });
  it("uses the stricter of the rule and the agent setting", () => {
    expect(checkUnanswered(sms(), rules, thread({ unanswered_outbound_count: 1 }), agent({ max_unanswered_messages: 1 })).stop).toBe(true);
  });
});

describe("step 4: money escalation", () => {
  it("discounts, late fees and orders always need approval, even with the rule off", () => {
    const off = parseRules([{ key: "ask_discount_late_fee", enabled: false, config: {} }]);
    expect(checkMoneyEscalation({ type: "apply_discount", quoteId: "q", discountPct: 5 }, off)).toMatchObject({ escalate: true, kind: "discount" });
    expect(checkMoneyEscalation({ type: "apply_late_fee", invoiceId: "i", feePct: 2 }, off)).toMatchObject({ escalate: true, kind: "late_fee" });
    expect(checkMoneyEscalation({ type: "purchase_order", supplierQuoteId: "s" }, off)).toMatchObject({ escalate: true });
  });
  it("money talk in a message escalates while price rules are on", () => {
    expect(checkMoneyEscalation(sms({ metadata: { money_related: true } }), rules).escalate).toBe(true);
    expect(checkMoneyEscalation(sms(), rules).escalate).toBe(false);
  });
});

describe("step 5: circuit breaker", () => {
  const now = new Date("2027-01-15T18:00:00Z");
  it("ignores small samples and healthy rates", () => {
    expect(circuitBreakerDecision({ total: 5, failed: 5 }, rules, agent(), now).state).toBe("ok");
    expect(circuitBreakerDecision({ total: 100, failed: 5 }, rules, agent(), now).state).toBe("ok");
  });
  it("warns first, then pauses if it keeps failing inside the window", () => {
    expect(circuitBreakerDecision({ total: 100, failed: 10 }, rules, agent(), now)).toEqual({ state: "warn", ratePct: 10 });
    expect(circuitBreakerDecision({ total: 100, failed: 10 }, rules, agent({ breaker_warned_at: "2027-01-15T12:00:00Z" }), now).state).toBe("pause");
    expect(circuitBreakerDecision({ total: 100, failed: 10 }, rules, agent({ breaker_warned_at: "2027-01-10T12:00:00Z" }), now).state).toBe("warn");
  });
});

describe("step 6: supervisor mode", () => {
  it("ask before sending turns every external action into an approval", () => {
    expect(checkMode(sms(), ws({ supervisor_mode: "ask_before_sending" }), rules, agent())).toMatchObject({ needsApproval: true, kind: "send_message" });
    expect(
      checkMode({ type: "create_task", title: "Call back" } as GuardedAction, ws({ supervisor_mode: "ask_before_sending" }), rules, agent()).needsApproval,
    ).toBe(false);
  });
  it("autopilot sends, but bookings outside working hours need an OK", () => {
    expect(checkMode(sms(), ws(), rules, agent()).needsApproval).toBe(false);
    const book = (startsAt: string) => ({ type: "book_appointment", startsAt }) as unknown as GuardedAction;
    const a = agent({ working_hours: { mode: "business" } });
    expect(checkMode(book("2027-01-15T18:00:00Z"), ws(), rules, a).needsApproval).toBe(false);
    expect(checkMode(book("2027-01-16T18:00:00Z"), ws(), rules, a).needsApproval).toBe(true);
  });
});
