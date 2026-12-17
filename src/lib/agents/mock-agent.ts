import "server-only";
import { formatInTimeZone } from "date-fns-tz";
import { term } from "@/lib/tenant/terminology";
import type { FullWorkspace } from "@/lib/supervisor/store";
import type { GuardedAction } from "@/lib/supervisor/types";
import type { TurnData } from "./context";
import { availableSlots, inServiceArea } from "./tools";

/**
 * Deterministic stand-in for the model, used when no Anthropic key is configured (mock mode, CI).
 * It follows the Lead Responder playbook (spec 12.4): one qualification question at a time, ZIP
 * check, price questions deferred to the site visit, hand-off on request or complaint, then offers
 * three slots and books the one picked. Other agents only acknowledge.
 */

export interface MockTurn {
  reply: string | null;
  actions: GuardedAction[];
  summary: string;
}

const HUMAN_RE = /\b(speak|talk|chat)\s+(to|with)\s+(a\s+)?(person|human|someone|somebody|owner|manager)\b|\breal person\b|\bcall me\b/i;
const UPSET_RE = /\b(complain|complaint|angry|furious|terrible|awful|lawyer|attorney|sue|lawsuit|injur|refund)\w*/i;
const DANGER_RE = /\b(gas smell|smell gas|sparks?|fire|flood(ing)?|burst pipe|electrocut)\w*/i;
const PRICE_RE = /\b(price|pricing|cost|how much|estimate|ballpark|rate|charge)\b/i;

interface Slot {
  starts_at: string;
  ends_at: string;
  label: string;
}

function pickSlot(text: string, offered: Slot[], tz: string): Slot | null {
  const t = text.toLowerCase();
  const n = /\b([1-3])\b/.exec(t);
  if (n) return offered[Number(n[1]) - 1] ?? null;
  for (const s of offered) {
    const day = formatInTimeZone(new Date(s.starts_at), tz, "EEEE").toLowerCase();
    if (t.includes(day) || t.includes(day.slice(0, 3))) return s;
  }
  if (/\b(first|earliest|soonest)\b/.test(t)) return offered[0] ?? null;
  return null;
}

export async function mockAgentTurn(
  ws: FullWorkspace,
  agent: { key: string; name: string },
  data: TurnData,
  trigger: { type: string },
  now: Date,
): Promise<MockTurn> {
  const owner = ws.owner_display_name || "the team";
  const visit = term(ws.terminology, "site_visit").toLowerCase();
  const first = data.contact?.full_name?.split(" ")[0];
  const lastIn = [...data.history].reverse().find((m) => m.direction === "inbound");
  const text = (lastIn?.body ?? "").trim();
  const aiSpokeBefore = data.history.some((m) => m.direction === "outbound" && m.sent_by_agent_id);
  const actions: GuardedAction[] = [];
  const threadId = data.thread?.id;
  const contactId = data.contact?.id;

  if (agent.key !== "lead_responder") {
    return {
      reply: text ? `Thanks${first ? ` ${first}` : ""}! I've passed this to the team and someone will follow up soon.` : null,
      actions,
      summary: `${agent.name} acknowledged`,
    };
  }

  if (text && (DANGER_RE.test(text) || UPSET_RE.test(text) || HUMAN_RE.test(text))) {
    const danger = DANGER_RE.test(text);
    actions.push({
      type: "handoff_to_human",
      reason: danger ? "Possible safety issue" : HUMAN_RE.test(text) ? "Asked for a person" : "Upset or complaint",
      urgency: danger ? "high" : "normal",
      threadId,
      contactId,
    });
    const reply = danger
      ? `That sounds urgent. If anyone is in danger, please call 911 or your utility right away. I'm getting ${owner} on this now.`
      : `No problem${first ? `, ${first}` : ""}. I'm passing this to ${owner} now and they'll get back to you shortly.`;
    return { reply, actions, summary: `Handed ${data.contact?.full_name ?? "a lead"} to ${owner}` };
  }

  const q = data.enquiry?.qualification ?? {};
  const answers: Record<string, unknown> = { ...q };
  const pending = typeof q._pending === "string" ? q._pending : null;
  const offered = Array.isArray(q._offered) ? (q._offered as Slot[]) : [];
  const enquiryId = data.enquiry?.id;
  let prefix = "";

  // They picked one of the offered slots.
  if (offered.length && text && contactId) {
    const slot = pickSlot(text, offered, ws.timezone);
    if (slot) {
      actions.push({ type: "book_appointment", contactId, enquiryId, startsAt: slot.starts_at, endsAt: slot.ends_at, kind: "site_visit" });
      if (enquiryId) actions.push({ type: "update_qualification", enquiryId, answers: { _offered: null, _pending: null } });
      return {
        reply: `You're booked for your ${visit} on ${slot.label}. We'll send a reminder the day before. Thanks${first ? `, ${first}` : ""}!`,
        actions,
        summary: `Booked a ${visit} for ${data.contact?.full_name ?? "a lead"}`,
      };
    }
  }

  // Save the answer to the question we asked last time (unless they asked about price instead).
  const askedPrice = PRICE_RE.test(text) && text.includes("?");
  if (pending && text && !askedPrice && enquiryId) {
    answers[pending] = text;
    actions.push({ type: "update_qualification", enquiryId, answers: { [pending]: text, _pending: null } });
    if (pending === "zip") {
      const area = inServiceArea(ws.service_area, text);
      if (!area.in_area) {
        actions.push({ type: "qualify_lead", enquiryId, qualified: false, score: 10, reason: area.reason });
        return {
          reply: `Thanks${first ? ` ${first}` : ""}. Unfortunately we don't cover that area yet, so we won't be the right fit this time. Good luck with the project!`,
          actions,
          summary: `${data.contact?.full_name ?? "A lead"} is outside the service area`,
        };
      }
    }
  }
  if (askedPrice) prefix = `Pricing depends on the ${visit}, so the team will confirm a number once they've seen it. `;

  const questions = ws.qualification_questions.filter((x) => (x as { required?: boolean }).required !== false && x.key !== "photos");
  const open = questions.filter(
    (x) => !(x.key === "name" && data.contact?.full_name) && (answers[x.key] === undefined || answers[x.key] === null || answers[x.key] === ""),
  );
  const nextQ = open[0];

  const greeting = !aiSpokeBefore && trigger.type !== "call/missed" ? `Hi${first ? ` ${first}` : ""}, thanks for reaching out to ${ws.name}! ` : "";

  if (nextQ && enquiryId) {
    actions.push({ type: "update_qualification", enquiryId, answers: { _pending: nextQ.key } });
    const prompt = (nextQ as { prompt?: string }).prompt ?? nextQ.label ?? nextQ.key;
    return { reply: `${greeting}${prefix}${prompt}`.trim(), actions, summary: `Asking ${data.contact?.full_name ?? "a lead"}: ${prompt}` };
  }

  // Everything answered: qualify and offer slots.
  if (enquiryId && contactId) {
    const inArea = typeof answers.zip === "string" ? inServiceArea(ws.service_area, answers.zip).in_area : true;
    actions.push({ type: "qualify_lead", enquiryId, qualified: inArea, score: inArea ? 75 : 20, reason: "Answered the qualification questions" });
    const slots = (await availableSlots(ws, now, new Date(now.getTime() + 10 * 86_400_000), 60, now)).slice(0, 3);
    if (slots.length) {
      actions.push({ type: "update_qualification", enquiryId, answers: { _offered: slots } });
      const list = slots.map((s, i) => `${i + 1}) ${s.label}`).join(", ");
      return {
        reply: `${greeting}${prefix}Thanks, that's everything I need. We can come out for a ${visit}: ${list}. Which works best?`,
        actions,
        summary: `Offering ${visit} times to ${data.contact?.full_name ?? "a lead"}`,
      };
    }
  }
  return { reply: `${greeting}${prefix}Thanks! ${owner} will be in touch to set up a ${visit}.`.trim(), actions, summary: "Replied" };
}
