import { formatInTimeZone, toZonedTime } from "date-fns-tz";
import type { FormatContext } from "./types";

const DEFAULT_FMT: FormatContext = { currency: "USD", locale: "en-US", timezone: "America/Los_Angeles" };

export function formatMoney(cents: number | bigint | null | undefined, ws: FormatContext = DEFAULT_FMT): string {
  const value = Number(cents ?? 0) / 100;
  return new Intl.NumberFormat(ws.locale, { style: "currency", currency: ws.currency, maximumFractionDigits: 0 }).format(value);
}

/** "$302K", "$1.4M". */
export function formatMoneyCompact(cents: number | bigint | null | undefined, ws: FormatContext = DEFAULT_FMT): string {
  const value = Number(cents ?? 0) / 100;
  return new Intl.NumberFormat(ws.locale, {
    style: "currency",
    currency: ws.currency,
    notation: "compact",
    maximumFractionDigits: Math.abs(value) >= 1_000_000 ? 1 : 0,
  }).format(value);
}

export function formatDateTime(ts: string | Date, ws: FormatContext = DEFAULT_FMT, pattern = "MMM d, h:mm a"): string {
  return formatInTimeZone(new Date(ts), ws.timezone, pattern);
}

export function formatDate(ts: string | Date, ws: FormatContext = DEFAULT_FMT, pattern = "MMM d, yyyy"): string {
  // Plain dates ("2026-03-01") are calendar dates, not instants: don't shift them across zones.
  if (typeof ts === "string" && /^\d{4}-\d{2}-\d{2}$/.test(ts)) {
    const [y, m, d] = ts.split("-").map(Number);
    return formatInTimeZone(new Date(Date.UTC(y, m - 1, d, 12)), "UTC", pattern);
  }
  return formatInTimeZone(new Date(ts), ws.timezone, pattern);
}

export function relativeTime(ts: string | Date, now: Date = new Date()): string {
  const diffSec = Math.round((now.getTime() - new Date(ts).getTime()) / 1000);
  if (diffSec < 60) return "Just now";
  const min = Math.floor(diffSec / 60);
  if (min < 60) return `${min}m ago`;
  const hours = Math.floor(min / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  const weeks = Math.floor(days / 7);
  if (days < 30) return `${weeks}w ago`;
  return `${Math.floor(days / 30)}mo ago`;
}

export type Greeting = "morning" | "afternoon" | "evening";

/** Greeting by workspace-local hour: morning < 12, afternoon < 18, else evening. */
export function greetingFor(now: Date, timezone: string): Greeting {
  const hour = toZonedTime(now, timezone).getHours();
  if (hour < 12) return "morning";
  if (hour < 18) return "afternoon";
  return "evening";
}

/** "Thursday 17 December" in the workspace timezone. */
export function headerDate(now: Date, timezone: string): string {
  return formatInTimeZone(now, timezone, "EEEE d MMMM");
}

/** Today's date (yyyy-MM-dd) in the workspace timezone. */
export function workspaceToday(timezone: string, now: Date = new Date()): string {
  return formatInTimeZone(now, timezone, "yyyy-MM-dd");
}

export function percentChange(current: number, previous: number): number | null {
  if (previous === 0) return current === 0 ? 0 : null;
  return Math.round(((current - previous) / previous) * 100);
}

export function formatSeconds(seconds: number | null | undefined): string {
  if (seconds == null) return "—";
  if (seconds < 60) return `${seconds}s`;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return s ? `${m}m ${s}s` : `${m}m`;
}
