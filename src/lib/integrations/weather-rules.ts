import type { WeatherRules } from "@/config/trade-presets/types";

export interface DayForecast {
  date: string;
  rain_probability_pct: number;
  wind_mph: number;
  temp_min_f: number;
  temp_max_f: number;
  humidity_pct?: number;
}

/** Preset weather rules (spec 3.1) against one day's forecast. Pure, for tests and the UI. */
export function evaluateWeatherRules(rules: Partial<WeatherRules> | null | undefined, f: DayForecast): { risky: boolean; reasons: string[] } {
  if (!rules) return { risky: false, reasons: [] };
  const reasons: string[] = [];
  if (rules.rain_probability_pct != null && f.rain_probability_pct >= rules.rain_probability_pct) reasons.push(`${f.rain_probability_pct}% chance of rain`);
  if (rules.wind_mph != null && f.wind_mph >= rules.wind_mph) reasons.push(`winds of ${Math.round(f.wind_mph)} mph`);
  if (rules.temp_min_f != null && f.temp_min_f <= rules.temp_min_f) reasons.push(`a low of ${Math.round(f.temp_min_f)}°F`);
  if (rules.temp_max_f != null && f.temp_max_f >= rules.temp_max_f) reasons.push(`a high of ${Math.round(f.temp_max_f)}°F`);
  if (rules.heat_index_f != null && f.temp_max_f >= rules.heat_index_f) reasons.push(`heat around ${Math.round(f.temp_max_f)}°F`);
  if (rules.humidity_pct != null && f.humidity_pct != null && f.humidity_pct >= rules.humidity_pct) reasons.push(`${f.humidity_pct}% humidity`);
  return { risky: reasons.length > 0, reasons };
}
