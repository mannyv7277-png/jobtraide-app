import type { TradePreset } from "./types";
import { ALWAYS_ON_AUTOMATIONS, COMMON_QUESTIONS, DEFAULT_PIPELINE_STAGES, divisions } from "./common";

export const roofing: TradePreset = {
  key: "roofing",
  label: "Roofing",
  divisions: divisions([
    ["Roof replacement", { weather_sensitive: true }],
    ["Roof repair", { weather_sensitive: true }],
    ["Tile roofing", { weather_sensitive: true }],
    ["Flat/commercial roofing", { weather_sensitive: true }],
    ["Gutters", { weather_sensitive: true }],
    "Inspections",
  ]),
  terminology: {
    site_visit: "Roof inspection",
    job: "Job",
    field_team: "Crews",
    quote: "Estimate",
    customer: "Customer",
  },
  qualification_questions: [
    ...COMMON_QUESTIONS,
    {
      key: "roof_type",
      prompt: "What type of roof is it: tile, shingle or flat?",
      type: "choice",
      options: ["Tile", "Shingle", "Flat", "Metal", "Not sure"],
      required: true,
    },
    { key: "roof_age", prompt: "Roughly how old is the roof?", type: "number", required: false },
    { key: "active_leak", prompt: "Is it leaking right now?", type: "boolean", required: true },
    { key: "insurance_claim", prompt: "Is this an insurance claim?", type: "boolean", required: false },
    { key: "stories", prompt: "How many stories is the home?", type: "number", required: false },
  ],
  budget_threshold_cents: 1000000,
  weather_sensitive: true,
  weather_rules: { rain_probability_pct: 40, wind_mph: 25 },
  recurring_service: false,
  default_agent_tone: "friendly_local",
  default_automations_on: [...ALWAYS_ON_AUTOMATIONS, "weather_reschedule"],
  pipeline_stages: DEFAULT_PIPELINE_STAGES,
};
