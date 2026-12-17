import type { QuietHoursConfig, RuleSet } from "./types";

export interface RuleRow {
  key: string;
  enabled: boolean;
  config: unknown;
}

function num(v: unknown, fallback: number): number {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : fallback;
}

function time(v: unknown, fallback: string): string {
  return typeof v === "string" && /^\d{1,2}:\d{2}$/.test(v) ? v : fallback;
}

/**
 * Turn supervisor_rules rows into a typed RuleSet. A rule missing from the table counts as enabled
 * with its default config (spec 6.6 defaults), so a half-provisioned workspace fails safe.
 */
export function parseRules(rows: RuleRow[], workspaceQuietHours?: Partial<QuietHoursConfig> | null): RuleSet {
  const by = new Map(rows.map((r) => [r.key, r]));
  const cfg = (key: string) => ((by.get(key)?.config ?? {}) as Record<string, unknown>) || {};
  const on = (key: string) => by.get(key)?.enabled ?? true;

  const qh = cfg("quiet_hours");
  const cb = cfg("circuit_breaker");
  return {
    price_talk_handoff: { enabled: on("price_talk_handoff") },
    max_unanswered: { enabled: on("max_unanswered"), max: Math.max(1, Math.round(num(cfg("max_unanswered").max, 3))) },
    quiet_hours: {
      enabled: on("quiet_hours"),
      start: time(qh.start, time(workspaceQuietHours?.start, "21:00")),
      end: time(qh.end, time(workspaceQuietHours?.end, "08:00")),
    },
    ask_discount_late_fee: { enabled: on("ask_discount_late_fee") },
    circuit_breaker: {
      enabled: on("circuit_breaker"),
      threshold_pct: num(cb.threshold_pct, 5),
      window_hours: num(cb.window_hours, 24),
      min_runs: num(cb.min_runs, 20),
    },
    book_without_asking: {
      enabled: on("book_without_asking"),
      working_hours_only: cfg("book_without_asking").working_hours_only !== false,
    },
  };
}
