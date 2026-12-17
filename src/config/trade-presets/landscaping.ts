import type { TradePreset } from "./types";
import { ALWAYS_ON_AUTOMATIONS, COMMON_QUESTIONS, DEFAULT_PIPELINE_STAGES, divisions } from "./common";

export const landscaping: TradePreset = {
  key: "landscaping",
  label: "Landscaping / Hardscaping",
  divisions: divisions([
    ["Landscape design & install", { weather_sensitive: true }],
    ["Patio covers", { weather_sensitive: true }],
    ["Pavers", { weather_sensitive: true }],
    ["Outdoor kitchens", { weather_sensitive: true }],
    ["Irrigation", { weather_sensitive: true }],
    ["Maintenance", { weather_sensitive: true }],
    ["Artificial turf", { weather_sensitive: true }],
  ]),
  terminology: {
    site_visit: "Site visit",
    job: "Project",
    field_team: "Crews",
    quote: "Estimate",
    customer: "Client",
  },
  qualification_questions: [
    ...COMMON_QUESTIONS,
    {
      key: "project_type",
      prompt: "What kind of project are you thinking about?",
      type: "choice",
      options: ["Landscape design & install", "Patio covers", "Pavers", "Outdoor kitchens", "Irrigation", "Maintenance", "Artificial turf"],
      required: true,
    },
    { key: "area_sq_ft", prompt: "Roughly how big is the area in square feet?", type: "number", required: false },
    { key: "hoa", prompt: "Is the property in an HOA?", type: "boolean", required: false },
    { key: "has_irrigation", prompt: "Is there irrigation already?", type: "boolean", required: false },
  ],
  budget_threshold_cents: 1500000,
  weather_sensitive: true,
  weather_rules: { rain_probability_pct: 60, heat_index_f: 100 },
  recurring_service: true,
  default_agent_tone: "friendly_local",
  default_automations_on: [...ALWAYS_ON_AUTOMATIONS, "weather_reschedule"],
  pipeline_stages: DEFAULT_PIPELINE_STAGES,
};
