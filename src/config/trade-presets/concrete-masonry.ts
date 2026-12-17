import type { TradePreset } from "./types";
import { ALWAYS_ON_AUTOMATIONS, COMMON_QUESTIONS, DEFAULT_PIPELINE_STAGES, divisions } from "./common";

export const concreteMasonry: TradePreset = {
  key: "concrete_masonry",
  label: "Concrete / Masonry",
  divisions: divisions([
    ["Driveways", { weather_sensitive: true }],
    ["Patios", { weather_sensitive: true }],
    ["Foundations", { weather_sensitive: true }],
    ["Retaining walls", { weather_sensitive: true }],
    ["Stamped/decorative", { weather_sensitive: true }],
    ["Repairs", { weather_sensitive: true }],
  ]),
  terminology: {
    site_visit: "Site estimate",
    job: "Job",
    field_team: "Crews",
    quote: "Estimate",
    customer: "Customer",
  },
  qualification_questions: [
    ...COMMON_QUESTIONS,
    {
      key: "area_type",
      prompt: "What area is it: driveway, patio, walkway, foundation or wall?",
      type: "choice",
      options: ["Driveway", "Patio", "Walkway", "Foundation", "Retaining wall", "Other"],
      required: true,
    },
    { key: "area_sq_ft", prompt: "Roughly how many square feet?", type: "number", required: false },
    { key: "remove_existing", prompt: "Does existing concrete need to come out?", type: "boolean", required: true },
    { key: "truck_access", prompt: "Can a concrete truck get close to the area?", type: "boolean", required: false },
  ],
  budget_threshold_cents: 800000,
  weather_sensitive: true,
  weather_rules: { rain_probability_pct: 50, temp_min_f: 40, temp_max_f: 95 },
  recurring_service: false,
  default_agent_tone: "concise_direct",
  default_automations_on: [...ALWAYS_ON_AUTOMATIONS, "weather_reschedule"],
  pipeline_stages: DEFAULT_PIPELINE_STAGES,
};
