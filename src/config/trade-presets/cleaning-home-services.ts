import type { TradePreset } from "./types";
import { ALWAYS_ON_AUTOMATIONS, COMMON_QUESTIONS, DEFAULT_PIPELINE_STAGES, divisions } from "./common";

export const cleaningHomeServices: TradePreset = {
  key: "cleaning_home_services",
  label: "Cleaning / Home Services",
  divisions: divisions(["Recurring house cleaning", "Deep cleaning", "Move-in/move-out", "Post-construction", "Commercial/janitorial", "Add-ons"]),
  terminology: {
    site_visit: "Walkthrough",
    job: "Clean",
    field_team: "Cleaners",
    quote: "Quote",
    customer: "Client",
  },
  qualification_questions: [
    ...COMMON_QUESTIONS,
    { key: "home_size", prompt: "How big is the home (beds, baths, or square feet)?", type: "text", required: true },
    { key: "frequency", prompt: "How often would you like cleaning?", type: "choice", options: ["One-time", "Weekly", "Biweekly", "Monthly"], required: true },
    { key: "pets", prompt: "Any pets in the home?", type: "boolean", required: false },
    { key: "preferred_days", prompt: "Which days work best for you?", type: "text", required: false },
  ],
  budget_threshold_cents: 20000,
  weather_sensitive: false,
  recurring_service: true,
  default_agent_tone: "warm_casual",
  default_automations_on: [...ALWAYS_ON_AUTOMATIONS],
  pipeline_stages: DEFAULT_PIPELINE_STAGES,
};
