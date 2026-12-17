import { TONE_OPTIONS } from "@/config/agents";
import { getTradePreset } from "@/config/trade-presets";
import { formatMoney } from "@/lib/tenant/format";
import { term } from "@/lib/tenant/terminology";
import { AGENT_PROMPTS, SHARED_PREAMBLE } from "./prompt-text";

export interface PromptWorkspace {
  name: string;
  trade_preset: string;
  owner_display_name: string | null;
  timezone: string;
  currency: string;
  locale: string;
  terminology: Record<string, string>;
  divisions: { key: string; label: string }[];
  qualification_questions: { key: string; prompt?: string; label?: string; required?: boolean }[];
  service_area: Record<string, unknown>;
  settings: Record<string, unknown>;
}

export interface PromptAgent {
  key: string;
  name: string;
  tone: string;
  instructions: string | null;
  description?: string | null;
}

const CHANNEL_NAMES: Record<string, string> = { sms: "SMS", whatsapp: "WhatsApp", email: "email", web: "web chat", voice: "a phone call" };

export function describeServiceArea(area: Record<string, unknown>): string {
  const zips = Array.isArray(area.zip_allowlist) ? (area.zip_allowlist as string[]) : [];
  if (zips.length) return `ZIP codes ${zips.slice(0, 20).join(", ")}${zips.length > 20 ? "…" : ""}`;
  const parts: string[] = [];
  if (area.radius_miles && area.center_zip) parts.push(`within about ${area.radius_miles} miles of ZIP ${area.center_zip}`);
  if (Array.isArray(area.states) && area.states.length) parts.push(`in ${(area.states as string[]).join(", ")}`);
  return parts.join(" ") || "ask the team";
}

/** Fill {placeholders}; unknown ones are left as-is so a typo is visible in logs, not silently blank. */
export function fill(template: string, vars: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? vars[k]! : m));
}

/** System prompt = shared preamble + agent prompt (spec 12.1 step 2). Workspace context is appended by the runtime. */
export function renderAgentPrompt(ws: PromptWorkspace, agent: PromptAgent, channel: string): string {
  const preset = getTradePreset(ws.trade_preset);
  const owner = ws.owner_display_name || "the owner";
  const tone = TONE_OPTIONS.find((t) => t.key === agent.tone) ?? TONE_OPTIONS[0]!;
  const questions = ws.qualification_questions.map((q) => q.prompt ?? q.label ?? q.key).filter(Boolean);
  const weather = (ws.settings.weather_rules ?? preset.weather_rules ?? {}) as { rain_probability_pct?: number };
  const budgetCents = typeof ws.settings.budget_threshold_cents === "number" ? ws.settings.budget_threshold_cents : preset.budget_threshold_cents;
  const vars: Record<string, string> = {
    agent_name: agent.name,
    company_name: ws.name,
    trade_label: preset.label.toLowerCase(),
    owner_display_name: owner,
    site_visit: term(ws.terminology, "site_visit").toLowerCase(),
    quote: term(ws.terminology, "quote").toLowerCase(),
    customer: term(ws.terminology, "customer").toLowerCase(),
    channel: CHANNEL_NAMES[channel] ?? channel,
    timezone: ws.timezone,
    currency: ws.currency,
    tone_description: tone.description,
    service_area_description: describeServiceArea(ws.service_area),
    division_labels: ws.divisions.map((d) => d.label).join(", ") || "general work",
    agent_instructions: agent.instructions?.trim() || "(none)",
    qualification_questions: questions.length ? questions.map((q, i) => `(${i + 1}) ${q}`).join(" ") : "name, ZIP code, what the project is, and timing",
    budget_threshold: formatMoney(budgetCents, { currency: ws.currency, locale: ws.locale, timezone: ws.timezone }),
    rain_probability_pct: String(weather.rain_probability_pct ?? 60),
  };
  const role =
    AGENT_PROMPTS[agent.key] ??
    `Role: ${agent.description?.trim() || "You help the team with customer conversations."}\n\nHand anything you are unsure about to ${owner}.`;
  return `${fill(SHARED_PREAMBLE, vars)}\n\n${fill(role, vars)}`;
}
