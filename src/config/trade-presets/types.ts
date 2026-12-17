export type TradePresetKey =
  | "general_contracting"
  | "roofing"
  | "landscaping"
  | "concrete_masonry"
  | "flooring"
  | "hvac"
  | "plumbing"
  | "electrical"
  | "painting"
  | "cleaning_home_services"
  | "custom";

export interface Division {
  key: string;
  label: string;
  color?: string;
  weather_sensitive?: boolean;
}

export interface QualificationQuestion {
  key: string;
  prompt: string;
  type: "text" | "number" | "choice" | "boolean" | "zip" | "photos" | "date";
  options?: string[];
  required: boolean;
}

export interface Terminology {
  site_visit: string;
  job: string;
  field_team: string;
  quote: string;
  customer: string;
}

export type AgentTone = "friendly_local" | "professional" | "warm_casual" | "concise_direct";

export interface WeatherRules {
  rain_probability_pct: number;
  wind_mph?: number;
  temp_min_f?: number;
  temp_max_f?: number;
  heat_index_f?: number;
  humidity_pct?: number;
}

export interface TradePreset {
  key: TradePresetKey;
  label: string;
  divisions: Division[];
  terminology: Terminology;
  qualification_questions: QualificationQuestion[];
  budget_threshold_cents: number;
  weather_sensitive: boolean;
  weather_rules?: WeatherRules;
  recurring_service: boolean;
  default_agent_tone: AgentTone;
  default_automations_on: string[];
  pipeline_stages: string[];
}
