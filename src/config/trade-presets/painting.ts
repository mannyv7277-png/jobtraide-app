import type { TradePreset } from "./types";
import { ALWAYS_ON_AUTOMATIONS, COMMON_QUESTIONS, DEFAULT_PIPELINE_STAGES, divisions } from "./common";

export const painting: TradePreset = {
  key: "painting",
  label: "Painting",
  divisions: divisions(["Interior painting", ["Exterior painting", { weather_sensitive: true }], "Cabinets", "Commercial", "Drywall repair"]),
  terminology: {
    site_visit: "Color consultation",
    job: "Job",
    field_team: "Crews",
    quote: "Estimate",
    customer: "Client",
  },
  qualification_questions: [
    ...COMMON_QUESTIONS,
    { key: "interior_exterior", prompt: "Is it interior, exterior or both?", type: "choice", options: ["Interior", "Exterior", "Both"], required: true },
    { key: "rooms_sq_ft", prompt: "Which rooms, or roughly how many square feet?", type: "text", required: false },
    { key: "color_chosen", prompt: "Have you picked colors yet?", type: "boolean", required: false },
    { key: "move_out_date", prompt: "Is there a move-out or deadline date?", type: "date", required: false },
  ],
  budget_threshold_cents: 500000,
  weather_sensitive: true,
  weather_rules: { rain_probability_pct: 40, humidity_pct: 85 },
  recurring_service: false,
  default_agent_tone: "warm_casual",
  default_automations_on: [...ALWAYS_ON_AUTOMATIONS, "weather_reschedule"],
  pipeline_stages: DEFAULT_PIPELINE_STAGES,
};
