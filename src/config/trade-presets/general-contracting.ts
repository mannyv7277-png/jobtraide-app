import type { TradePreset } from "./types";
import { ALWAYS_ON_AUTOMATIONS, COMMON_QUESTIONS, DEFAULT_PIPELINE_STAGES, divisions } from "./common";

export const generalContracting: TradePreset = {
  key: "general_contracting",
  label: "General Contracting",
  divisions: divisions([
    "Kitchen remodels",
    "Bathroom remodels",
    ["Additions", { weather_sensitive: true }],
    ["ADUs", { weather_sensitive: true }],
    "Whole-home remodels",
    "Commercial TI",
  ]),
  terminology: {
    site_visit: "Site walk",
    job: "Project",
    field_team: "Field team",
    quote: "Proposal",
    customer: "Client",
  },
  qualification_questions: [
    ...COMMON_QUESTIONS,
    {
      key: "project_type",
      prompt: "What kind of project is it?",
      type: "choice",
      options: ["Kitchen remodels", "Bathroom remodels", "Additions", "ADUs", "Whole-home remodels", "Commercial TI"],
      required: true,
    },
    { key: "owns_property", prompt: "Do you own the property?", type: "boolean", required: true },
    {
      key: "budget_range",
      prompt: "Do you have a rough budget range in mind?",
      type: "choice",
      options: ["Under $25k", "$25k-$75k", "$75k-$150k", "$150k+", "Not sure yet"],
      required: true,
    },
    { key: "has_plans", prompt: "Do you already have plans or architect drawings?", type: "boolean", required: false },
    { key: "hoa_approval", prompt: "Will you need HOA approval?", type: "boolean", required: false },
  ],
  budget_threshold_cents: 2500000,
  weather_sensitive: true,
  weather_rules: { rain_probability_pct: 70, wind_mph: 30 },
  recurring_service: false,
  default_agent_tone: "friendly_local",
  default_automations_on: [...ALWAYS_ON_AUTOMATIONS, "weather_reschedule"],
  pipeline_stages: DEFAULT_PIPELINE_STAGES,
};
