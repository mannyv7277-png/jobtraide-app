import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import type { WorkingHours } from "./types";

/** "HH:mm" → minutes after midnight. Invalid input falls back to 0. */
export function toMinutes(hhmm: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return 0;
  return Math.min(23, Number(m[1])) * 60 + Math.min(59, Number(m[2]));
}

function addDays(ymd: string, days: number): string {
  const [y, mo, d] = ymd.split("-").map(Number) as [number, number, number];
  const dt = new Date(Date.UTC(y, mo - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

/** Local wall-clock parts of `at` in `timeZone`. */
export function localParts(at: Date, timeZone: string) {
  const ymd = formatInTimeZone(at, timeZone, "yyyy-MM-dd");
  const hm = formatInTimeZone(at, timeZone, "HH:mm");
  const dow = Number(formatInTimeZone(at, timeZone, "i")) % 7; // ISO 1=Mon..7=Sun → 0=Sun
  return { ymd, minutes: toMinutes(hm), dow };
}

/** True when `minutes` falls in [start, end), where the window may wrap past midnight. */
export function inWindow(minutes: number, start: string, end: string): boolean {
  const s = toMinutes(start);
  const e = toMinutes(end);
  if (s === e) return false; // empty window
  return s < e ? minutes >= s && minutes < e : minutes >= s || minutes < e;
}

/**
 * Quiet hours in the workspace timezone. Returns null outside the window, else the UTC instant
 * the window ends (the next local `end` time), which is when deferred messages go out.
 */
export function quietHoursEnd(now: Date, timeZone: string, start: string, end: string): Date | null {
  const { ymd, minutes } = localParts(now, timeZone);
  if (!inWindow(minutes, start, end)) return null;
  const endMin = toMinutes(end);
  const endDay = minutes >= endMin ? addDays(ymd, 1) : ymd;
  const hh = String(Math.floor(endMin / 60)).padStart(2, "0");
  const mm = String(endMin % 60).padStart(2, "0");
  return fromZonedTime(`${endDay}T${hh}:${mm}:00`, timeZone);
}

export const BUSINESS_HOURS: Required<Omit<WorkingHours, "mode">> = { start: "08:00", end: "18:00", days: [1, 2, 3, 4, 5] };

/** Whether `at` is inside the agent's working hours, in the workspace timezone. */
export function withinWorkingHours(at: Date, timeZone: string, hours: WorkingHours | null | undefined): boolean {
  if (!hours || hours.mode === "24_7") return true;
  const cfg = hours.mode === "business" ? BUSINESS_HOURS : { ...BUSINESS_HOURS, ...hours };
  const { minutes, dow } = localParts(at, timeZone);
  if (!cfg.days.includes(dow)) return false;
  return inWindow(minutes, cfg.start, cfg.end);
}
