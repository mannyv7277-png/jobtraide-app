import type { TradePreset } from "./types";
import { ALWAYS_ON_AUTOMATIONS, COMMON_QUESTIONS, DEFAULT_PIPELINE_STAGES, divisions } from "./common";

export const hvac: TradePreset = {
  key: "hvac",
  label: "HVAC",
  divisions: divisions(["AC install", "AC repair", "Heating", "Maintenance plans", "Ductwork", "Indoor air quality"]),
  terminology: {
    site_visit: "Diagnostic visit",
    job: "Service",
    field_team: "Technicians",
    quote: "Estimate",
    customer: "Customer",
  },
  qualification_questions: [
    ...COMMON_QUESTIONS,
    {
      key: "system_type",
      prompt: "What kind of system do you have?",
      type: "choice",
      options: ["Central AC", "Heat pump", "Furnace", "Mini-split", "Not sure"],
      required: true,
    },
    {
      key: "issue_or_replacement",
      prompt: "Is something broken, or are you looking to replace the system?",
      type: "choice",
      options: ["Repair", "Replacement", "Maintenance"],
      required: true,
    },
    { key: "system_age", prompt: "Roughly how old is the system?", type: "number", required: false },
    { key: "emergency", prompt: "Are you without cooling or heating right now?", type: "boolean", required: true },
    { key: "maintenance_plan", prompt: "Would you like to hear about our maintenance plan?", type: "boolean", required: false },
  ],
  budget_threshold_cents: 600000,
  weather_sensitive: false,
  recurring_service: true,
  default_agent_tone: "professional",
  default_automations_on: [...ALWAYS_ON_AUTOMATIONS],
  pipeline_stages: DEFAULT_PIPELINE_STAGES,
};
