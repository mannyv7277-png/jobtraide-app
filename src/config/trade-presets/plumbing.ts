import type { TradePreset } from "./types";
import { ALWAYS_ON_AUTOMATIONS, COMMON_QUESTIONS, DEFAULT_PIPELINE_STAGES, divisions } from "./common";

export const plumbing: TradePreset = {
  key: "plumbing",
  label: "Plumbing",
  divisions: divisions(["Repairs", "Water heaters", "Drain/sewer", "Repipes", "Fixtures", "Emergency"]),
  terminology: {
    site_visit: "Service call",
    job: "Job",
    field_team: "Technicians",
    quote: "Estimate",
    customer: "Customer",
  },
  qualification_questions: [
    ...COMMON_QUESTIONS,
    { key: "issue", prompt: "What's going on?", type: "text", required: true },
    { key: "emergency", prompt: "Is there an active leak or backup right now?", type: "boolean", required: true },
    { key: "water_off", prompt: "Have you been able to shut the water off?", type: "boolean", required: false },
    {
      key: "property_type",
      prompt: "Is it a house, condo, or commercial property?",
      type: "choice",
      options: ["House", "Condo/apartment", "Commercial"],
      required: false,
    },
  ],
  budget_threshold_cents: 300000,
  weather_sensitive: false,
  recurring_service: false,
  default_agent_tone: "concise_direct",
  default_automations_on: [...ALWAYS_ON_AUTOMATIONS],
  pipeline_stages: DEFAULT_PIPELINE_STAGES,
};
