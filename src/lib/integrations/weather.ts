import "server-only";
import { formatInTimeZone } from "date-fns-tz";
import { getTradePreset } from "@/config/trade-presets";
import type { WeatherRules } from "@/config/trade-presets/types";
import { integrationsMode } from "@/lib/channels";
import { db } from "@/lib/supervisor/store";
import type { Json } from "@/types/database";
import { evaluateWeatherRules, type DayForecast } from "./weather-rules";

/**
 * Spec 15.5: OpenWeatherMap One Call 3.0 by the workspace's lat/lon (workspaces.weather), cached in
 * weather_snapshots. In mock mode the forecast comes from workspaces.weather.mock_forecast
 * ({ "YYYY-MM-DD" | "default": {...} }) or a clear day.
 */
interface WsWeather {
  id: string;
  timezone: string;
  trade_preset: string;
  weather: Record<string, unknown>;
}

const CLEAR: Omit<DayForecast, "date"> = { rain_probability_pct: 10, wind_mph: 8, temp_min_f: 55, temp_max_f: 72, humidity_pct: 50 };

export function weatherRulesFor(ws: WsWeather): Partial<WeatherRules> | null {
  const own = ws.weather?.rules as Partial<WeatherRules> | undefined;
  return own && Object.keys(own).length ? own : (getTradePreset(ws.trade_preset).weather_rules ?? null);
}

async function fetchOpenWeather(ws: WsWeather, date: string): Promise<DayForecast | null> {
  const key = process.env.OPENWEATHER_API_KEY;
  const lat = Number(ws.weather?.lat);
  const lon = Number(ws.weather?.lon);
  if (!key || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const url = `https://api.openweathermap.org/data/3.0/onecall?lat=${lat}&lon=${lon}&exclude=current,minutely,hourly,alerts&units=imperial&appid=${key}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`OpenWeather ${res.status}`);
  const json = (await res.json()) as { daily?: { dt: number; pop?: number; wind_speed?: number; humidity?: number; temp?: { min?: number; max?: number } }[] };
  const day = json.daily?.find((d) => formatInTimeZone(new Date(d.dt * 1000), ws.timezone, "yyyy-MM-dd") === date);
  if (!day) return null;
  return {
    date,
    rain_probability_pct: Math.round((day.pop ?? 0) * 100),
    wind_mph: day.wind_speed ?? 0,
    temp_min_f: day.temp?.min ?? 0,
    temp_max_f: day.temp?.max ?? 0,
    humidity_pct: day.humidity,
  };
}

function mockForecast(ws: WsWeather, date: string): DayForecast {
  const mock = (ws.weather?.mock_forecast ?? {}) as Record<string, Partial<DayForecast>>;
  return { date, ...CLEAR, ...(mock.default ?? {}), ...(mock[date] ?? {}) };
}

export async function getForecast(ws: WsWeather, date: string): Promise<DayForecast> {
  const live = integrationsMode() === "live" && process.env.OPENWEATHER_API_KEY;
  let f: DayForecast | null = null;
  let source = "mock";
  if (live) {
    const { data: cached } = await db()
      .from("weather_snapshots")
      .select("*")
      .eq("workspace_id", ws.id)
      .eq("forecast_date", date)
      .gte("fetched_at", new Date(Date.now() - 3 * 3600_000).toISOString())
      .maybeSingle();
    if (cached) {
      return {
        date,
        rain_probability_pct: cached.rain_probability_pct ?? 0,
        wind_mph: Number(cached.wind_mph ?? 0),
        temp_min_f: Number(cached.temp_min_f ?? 0),
        temp_max_f: Number(cached.temp_max_f ?? 0),
        humidity_pct: (cached.raw as { humidity_pct?: number } | null)?.humidity_pct,
      };
    }
    f = await fetchOpenWeather(ws, date).catch((e) => {
      console.error("[weather]", e);
      return null;
    });
    source = "openweather";
  }
  f ??= mockForecast(ws, date);
  await db()
    .from("weather_snapshots")
    .upsert(
      {
        workspace_id: ws.id,
        forecast_date: date,
        rain_probability_pct: f.rain_probability_pct,
        wind_mph: f.wind_mph,
        temp_min_f: f.temp_min_f,
        temp_max_f: f.temp_max_f,
        raw: { ...f, source } as unknown as NonNullable<Json>,
        fetched_at: new Date().toISOString(),
      },
      { onConflict: "workspace_id,forecast_date" },
    );
  return f;
}

export async function checkWeatherRisk(ws: WsWeather, date: string) {
  const forecast = await getForecast(ws, date);
  const { risky, reasons } = evaluateWeatherRules(weatherRulesFor(ws), forecast);
  const reason = risky ? `Forecast shows ${reasons.join(" and ")}` : "";
  return { risky, reason, forecast };
}
