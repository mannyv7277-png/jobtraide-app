import type { TradePreset } from "./types";
import { ALWAYS_ON_AUTOMATIONS, COMMON_QUESTIONS, DEFAULT_PIPELINE_STAGES, divisions } from "./common";

export const flooring: TradePreset = {
  key: "flooring",
  label: "Flooring",
  divisions: divisions(["Hardwood", "LVP/Laminate", "Tile", "Carpet", "Epoxy/garage", "Refinishing"]),
  terminology: {
    site_visit: "In-home measure",
    job: "Install",
    field_team: "Installers",
    quote: "Quote",
    customer: "Customer",
  },
  qualification_questions: [
    ...COMMON_QUESTIONS,
    { key: "rooms_sq_ft", prompt: "Which rooms, or roughly how many square feet?", type: "text", required: true },
    {
      key: "material",
      prompt: "Do you have a material in mind?",
      type: "choice",
      options: ["Hardwood", "LVP/Laminate", "Tile", "Carpet", "Epoxy/garage", "Refinishing"],
      required: false,
    },
    { key: "remove_old", prompt: "Does old flooring need to be removed?", type: "boolean", required: true },
    { key: "occupied", prompt: "Will you be living there during the install?", type: "boolean", required: false },
  ],
  budget_threshold_cents: 500000,
  weather_sensitive: false,
  recurring_service: false,
  default_agent_tone: "warm_casual",
  default_automations_on: [...ALWAYS_ON_AUTOMATIONS],
  pipeline_stages: DEFAULT_PIPELINE_STAGES,
};
