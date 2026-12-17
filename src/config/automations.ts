import type { AgentKey } from "./agents";

export type AutomationCategory = "leads" | "nurture_sequences" | "jobs_site" | "money" | "reviews";

export interface AutomationDefinition {
  key: string;
  category: AutomationCategory;
  /** May contain {site_visit} etc. — rendered with the workspace terminology. */
  name: string;
  description: string;
  agent_key: Exclude<AgentKey, "custom" | "supervisor">;
  trigger: string;
  icon: string;
  color: string;
  minutes_saved_per_run: number;
  /** true/false, or "preset_weather" = on when the trade preset is weather-sensitive. */
  default_on: boolean | "preset_weather";
}

export const AUTOMATION_CATEGORIES: { key: AutomationCategory; label: string }[] = [
  { key: "leads", label: "Leads" },
  { key: "nurture_sequences", label: "Nurture & sequences" },
  { key: "jobs_site", label: "Jobs & site" },
  { key: "money", label: "Money" },
  { key: "reviews", label: "Reviews" },
];

/** Spec section 11 — the 18 automations. */
export const AUTOMATIONS: AutomationDefinition[] = [
  {
    key: "missed_call_text_back",
    category: "leads",
    name: "Missed call → instant text-back",
    description: "Every missed call gets a text within 10 seconds, then AI qualifies the lead and books a {site_visit}.",
    agent_key: "lead_responder",
    trigger: "Twilio missed call",
    icon: "phone-missed",
    color: "#EF4444",
    minutes_saved_per_run: 6,
    default_on: true,
  },
  {
    key: "whatsapp_ai_247",
    category: "leads",
    name: "WhatsApp AI answers 24/7",
    description: "Answers questions in your tone, sends price guides and books free {site_visit}s from your business number.",
    agent_key: "lead_responder",
    trigger: "Inbound WhatsApp",
    icon: "message-circle",
    color: "#22B573",
    minutes_saved_per_run: 5,
    default_on: true,
  },
  {
    key: "web_lead_intake",
    category: "leads",
    name: "New lead → qualify → book {site_visit}",
    description: "Website, Meta and Google leads get an instant reply, qualification and {site_visit} booking.",
    agent_key: "lead_responder",
    trigger: "Lead webhook",
    icon: "zap",
    color: "#1F5FE0",
    minutes_saved_per_run: 12,
    default_on: true,
  },
  {
    key: "speed_to_lead_escalation",
    category: "leads",
    name: "Speed-to-lead alert",
    description: "If a new lead isn't answered in 5 minutes, alert the office and retry on another channel.",
    agent_key: "lead_responder",
    trigger: "Timer after lead",
    icon: "alarm-clock",
    color: "#F5A524",
    minutes_saved_per_run: 2,
    default_on: true,
  },
  {
    key: "old_lead_reactivation",
    category: "nurture_sequences",
    name: "Old lead reactivation",
    description: "Every Monday finds leads that went quiet 90+ days ago and sends a personal note.",
    agent_key: "nurture",
    trigger: "Cron Mon 9 AM",
    icon: "refresh-cw",
    color: "#22B573",
    minutes_saved_per_run: 4,
    default_on: true,
  },
  {
    key: "nurture_21_day",
    category: "nurture_sequences",
    name: "21-day nurture",
    description: "Keeps warm leads engaged with helpful check-ins over 21 days until they're ready to talk.",
    agent_key: "nurture",
    trigger: "Lead handed to nurture",
    icon: "leaf",
    color: "#12A3B5",
    minutes_saved_per_run: 4,
    default_on: true,
  },
  {
    key: "quote_follow_up",
    category: "nurture_sequences",
    name: "{quote} follow-up sequence",
    description: "Chases unsigned {quote}s at 2, 5 and 10 days, then stops and tells you.",
    agent_key: "sequence",
    trigger: "Quote sent",
    icon: "send",
    color: "#7C5CFF",
    minutes_saved_per_run: 5,
    default_on: true,
  },
  {
    key: "lost_quote_winback",
    category: "nurture_sequences",
    name: "Lost {quote} win-back",
    description: "30 days after a lost {quote}, asks if plans changed and offers a fresh {site_visit}.",
    agent_key: "nurture",
    trigger: "Quote declined/expired + 30d",
    icon: "trophy",
    color: "#A855F7",
    minutes_saved_per_run: 4,
    default_on: false,
  },
  {
    key: "survey_reminders",
    category: "jobs_site",
    name: "{site_visit} reminders + no-show rebook",
    description: "Reminds clients the day before and the morning of, then rebooks no-shows.",
    agent_key: "scheduler",
    trigger: "Appointment booked",
    icon: "calendar",
    color: "#12A3B5",
    minutes_saved_per_run: 3,
    default_on: true,
  },
  {
    key: "weather_reschedule",
    category: "jobs_site",
    name: "Weather check → reschedule outdoor work",
    description: "Checks the forecast at 6 AM and moves weather-sensitive work when risk is high.",
    agent_key: "scheduler",
    trigger: "Cron daily 6 AM local",
    icon: "cloud-rain",
    color: "#0EA5E9",
    minutes_saved_per_run: 15,
    default_on: "preset_weather",
  },
  {
    key: "daily_client_update",
    category: "jobs_site",
    name: "Daily client update from site",
    description: "Turns crew photos and notes into a friendly end-of-day update for the client.",
    agent_key: "site_ops",
    trigger: "Job update submitted / 4 PM",
    icon: "hard-hat",
    color: "#64748B",
    minutes_saved_per_run: 10,
    default_on: true,
  },
  {
    key: "sub_insurance_watch",
    category: "jobs_site",
    name: "Subcontractor insurance watch",
    description: "Flags subcontractors whose insurance or license expires within 30 days.",
    agent_key: "site_ops",
    trigger: "Cron daily 7 AM",
    icon: "shield-check",
    color: "#1F5FE0",
    minutes_saved_per_run: 8,
    default_on: true,
  },
  {
    key: "payment_reminders",
    category: "money",
    name: "Invoice payment reminders",
    description: "Friendly reminders before and after the due date; late fees always need your OK.",
    agent_key: "payments",
    trigger: "Invoice due dates",
    icon: "receipt",
    color: "#F5A524",
    minutes_saved_per_run: 5,
    default_on: true,
  },
  {
    key: "supplier_price_watch",
    category: "money",
    name: "Supplier price watch",
    description: "Reads supplier emails, compares prices to the job budget and flags anything over 5%.",
    agent_key: "supplier",
    trigger: "Inbound supplier email",
    icon: "package",
    color: "#EF4444",
    minutes_saved_per_run: 15,
    default_on: true,
  },
  {
    key: "quote_ready_review",
    category: "money",
    name: "{quote} ready for review",
    description: "Notifies you when a {quote} is submitted for review and nudges if it waits over 24h.",
    agent_key: "sequence",
    trigger: "Quote in review",
    icon: "file-check",
    color: "#7C5CFF",
    minutes_saved_per_run: 3,
    default_on: true,
  },
  {
    key: "payment_received_receipt",
    category: "money",
    name: "Payment received → thank you",
    description: "Sends a receipt/thank-you and updates the job's payment stage.",
    agent_key: "payments",
    trigger: "Payment recorded",
    icon: "wallet",
    color: "#22B573",
    minutes_saved_per_run: 3,
    default_on: false,
  },
  {
    key: "review_request",
    category: "reviews",
    name: "Review request after completion",
    description: "Asks happy clients for a Google review after the job is completed.",
    agent_key: "reputation",
    trigger: "Job completed + 1d",
    icon: "star",
    color: "#EAB308",
    minutes_saved_per_run: 4,
    default_on: true,
  },
  {
    key: "review_reply_drafts",
    category: "reviews",
    name: "Review reply drafts",
    description: "Drafts replies to new reviews for your approval.",
    agent_key: "reputation",
    trigger: "New review (manual/import)",
    icon: "thumbs-up",
    color: "#F5A524",
    minutes_saved_per_run: 6,
    default_on: false,
  },
];

export interface SupervisorRuleDefault {
  key: string;
  label: string;
  description: string;
  config: Record<string, unknown>;
}

/** Spec 6.6 default rules. {owner} and {site_visit} are rendered at provisioning. */
export const SUPERVISOR_RULE_DEFAULTS: SupervisorRuleDefault[] = [
  { key: "price_talk_handoff", label: "Send price talk to {owner}", description: "Agents stop and hand it to you", config: {} },
  { key: "max_unanswered", label: "Max 3 messages without a reply", description: "Then pause and try another channel", config: { max: 3 } },
  { key: "quiet_hours", label: "Quiet hours 9pm to 8am", description: "Messages wait until the morning", config: { start: "21:00", end: "08:00" } },
  { key: "ask_discount_late_fee", label: "Ask before any discount or late fee", description: "Always up to {owner} to decide", config: {} },
  {
    key: "circuit_breaker",
    label: "Pause an agent if errors pass 5%",
    description: "Supervisor alerts the first, then pauses",
    config: { threshold_pct: 5, window_hours: 24, min_runs: 20 },
  },
  { key: "book_without_asking", label: "Book {site_visit}s without asking", description: "Inside working hours only", config: { working_hours_only: true } },
];
