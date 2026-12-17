import type { TradePreset } from "./types";
import { ALWAYS_ON_AUTOMATIONS, COMMON_QUESTIONS, DEFAULT_PIPELINE_STAGES, divisions } from "./common";

export const electrical: TradePreset = {
  key: "electrical",
  label: "Electrical",
  divisions: divisions(["Panel upgrades", "EV chargers", "Lighting", "Rewiring", "Generators", "Troubleshooting"]),
  terminology: {
    site_visit: "Site estimate",
    job: "Job",
    field_team: "Electricians",
    quote: "Estimate",
    customer: "Customer",
  },
  qualification_questions: [
    ...COMMON_QUESTIONS,
    {
      key: "request_type",
      prompt: "What do you need help with?",
      type: "choice",
      options: ["Panel upgrades", "EV chargers", "Lighting", "Rewiring", "Generators", "Troubleshooting"],
      required: true,
    },
    { key: "panel_info", prompt: "Do you know your panel brand or amps?", type: "text", required: false },
    { key: "urgent_hazard", prompt: "Are you seeing sparks, burning smells, or anything that feels dangerous?", type: "boolean", required: true },
  ],
  budget_threshold_cents: 400000,
  weather_sensitive: false,
  recurring_service: false,
  default_agent_tone: "professional",
  default_automations_on: [...ALWAYS_ON_AUTOMATIONS],
  pipeline_stages: DEFAULT_PIPELINE_STAGES,
};
