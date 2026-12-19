import type { AgentTone } from "./trade-presets/types";

export type AgentKey = "lead_responder" | "nurture" | "sequence" | "scheduler" | "payments" | "site_ops" | "supplier" | "reputation" | "supervisor" | "custom";

export interface AgentDefault {
  key: Exclude<AgentKey, "custom">;
  name: string;
  description: string;
  color: string;
  icon: string; // lucide icon name (kebab-case, as stored in DB)
  model_tier: "fast" | "best";
  handoff_condition: string;
  handoff_options: string[];
}

/** Spec 12.5. Colors are semantic names resolved to hex in AGENT_COLOR_HEX. */
export const AGENT_DEFAULTS: AgentDefault[] = [
  {
    key: "lead_responder",
    name: "Lead Responder",
    description: "Replies to new inquiries and missed calls in seconds, qualifies them and books the first visit.",
    color: "blue",
    icon: "zap",
    model_tier: "fast",
    handoff_condition: "Asks for a firm price",
    handoff_options: ["Asks for a firm price", "Angry or complaint", "Outside service area but insists"],
  },
  {
    key: "nurture",
    name: "Nurture Agent",
    description: "Keeps warm leads engaged and reactivates leads that went quiet.",
    color: "green",
    icon: "refresh-cw",
    model_tier: "fast",
    handoff_condition: "Ready to talk or asks about price",
    handoff_options: ["Ready to talk or asks about price", "Angry or complaint", "Anything about money"],
  },
  {
    key: "sequence",
    name: "Sequence Agent",
    description: "Follows up on sent quotes and nudges quotes waiting for internal review.",
    color: "purple",
    icon: "send",
    model_tier: "fast",
    handoff_condition: "Asks for a discount",
    handoff_options: ["Asks for a discount", "Has a cheaper quote", "Any complaint"],
  },
  {
    key: "scheduler",
    name: "Scheduler",
    description: "Books visits, sends reminders, rebooks no-shows and checks the weather.",
    color: "teal",
    icon: "calendar",
    model_tier: "fast",
    handoff_condition: "Needs a time outside working hours",
    handoff_options: ["Needs a time outside working hours", "Any complaint", "Wants to cancel the job"],
  },
  {
    key: "payments",
    name: "Payments Agent",
    description: "Sends friendly invoice reminders and proposes late fees for your OK.",
    color: "amber",
    icon: "receipt",
    model_tier: "fast",
    handoff_condition: "Disputes the invoice",
    handoff_options: ["Disputes the invoice", "Says they already paid", "Asks for a payment plan"],
  },
  {
    key: "site_ops",
    name: "Site Ops Agent",
    description: "Writes daily client updates from site and watches subcontractor insurance.",
    color: "slate",
    icon: "hard-hat",
    model_tier: "fast",
    handoff_condition: "A delay or problem on site",
    handoff_options: ["A delay or problem on site", "Any complaint", "Anything about money"],
  },
  {
    key: "supplier",
    name: "Supplier Agent",
    description: "Reads supplier emails and quotes, tracks prices and flags increases.",
    color: "red",
    icon: "package",
    model_tier: "best",
    handoff_condition: "Price is negotiated or a complaint comes in",
    handoff_options: ["Price is negotiated or a complaint comes in", "Anything about money", "Any complaint"],
  },
  {
    key: "reputation",
    name: "Reputation Agent",
    description: "Asks happy clients for reviews and drafts replies for your approval.",
    color: "yellow",
    icon: "star",
    model_tier: "fast",
    handoff_condition: "A negative review comes in",
    handoff_options: ["A negative review comes in", "Any complaint"],
  },
];

export const AGENT_COLOR_HEX: Record<string, string> = {
  blue: "#1F5FE0",
  green: "#22B573",
  purple: "#7C5CFF",
  teal: "#12A3B5",
  amber: "#F5A524",
  slate: "#64748B",
  red: "#EF4444",
  yellow: "#EAB308",
};

export function agentColor(color: string | null | undefined): string {
  if (!color) return AGENT_COLOR_HEX.slate;
  return AGENT_COLOR_HEX[color] ?? color;
}

export const TONE_OPTIONS: { key: AgentTone; label: string; description: string }[] = [
  { key: "friendly_local", label: "Friendly & local", description: "Speak like a friendly local contractor. Warm, short, plain words. No corporate jargon." },
  { key: "professional", label: "Professional", description: "Polite, professional, clear. Full sentences. No slang." },
  { key: "warm_casual", label: "Warm & casual", description: "Friendly and casual, like texting a neighbor. Contractions are fine." },
  { key: "concise_direct", label: "Concise & direct", description: "Brief and to the point. One question at a time." },
];

export const DEFAULT_AGENT_INSTRUCTIONS =
  "Speak like a friendly local {trade_person}. Keep messages short. Never give a fixed price before a {site_visit}. Hand anything about money to {owner}.";
