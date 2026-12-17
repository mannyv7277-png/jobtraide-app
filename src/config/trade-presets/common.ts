import type { Division, QualificationQuestion } from "./types";

/** Palette used to colour divisions in charts when a preset doesn't specify one. */
export const DIVISION_COLORS = ["#1F5FE0", "#12A3B5", "#7C5CFF", "#F5A524", "#22B573", "#EF4444", "#0EA5E9", "#A855F7"];

export function divisions(labels: Array<string | [string, Partial<Division>]>): Division[] {
  return labels.map((entry, i) => {
    const [label, extra] = typeof entry === "string" ? [entry, {}] : entry;
    const key = label
      .toLowerCase()
      .replace(/&/g, "and")
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_|_$/g, "");
    return { key, label, color: DIVISION_COLORS[i % DIVISION_COLORS.length], ...extra };
  });
}

/** Asked by every preset (spec 3.3). */
export const COMMON_QUESTIONS: QualificationQuestion[] = [
  { key: "name", prompt: "What's your name?", type: "text", required: true },
  { key: "zip", prompt: "What's the ZIP code of the property?", type: "zip", required: true },
  {
    key: "contact_channel",
    prompt: "What's the best way to reach you: text, WhatsApp, email or a call?",
    type: "choice",
    options: ["Text", "WhatsApp", "Email", "Call"],
    required: true,
  },
  {
    key: "timeline",
    prompt: "When are you hoping to get this done?",
    type: "choice",
    options: ["ASAP", "Within a month", "1-3 months", "3+ months", "Just researching"],
    required: true,
  },
  { key: "photos", prompt: "If it's easy, could you send a couple of photos?", type: "photos", required: false },
];

/** Stage template; {site_visit} is replaced with the preset term. */
export const DEFAULT_PIPELINE_STAGES = [
  "New enquiry",
  "Contacted",
  "Qualified",
  "{site_visit} booked",
  "{site_visit} done",
  "Quote sent",
  "Negotiation",
  "Won",
  "In progress",
  "Completed",
  "Review requested",
  "Lost",
];

export const ALWAYS_ON_AUTOMATIONS = [
  "missed_call_text_back",
  "whatsapp_ai_247",
  "web_lead_intake",
  "speed_to_lead_escalation",
  "old_lead_reactivation",
  "nurture_21_day",
  "quote_follow_up",
  "survey_reminders",
  "daily_client_update",
  "sub_insurance_watch",
  "payment_reminders",
  "supplier_price_watch",
  "quote_ready_review",
  "review_request",
];
