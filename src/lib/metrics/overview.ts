import { formatInTimeZone } from "date-fns-tz";

export interface MonthlyRow {
  month: string; // yyyy-MM-01
  value_cents: number;
  wins_count: number;
}

export interface MonthPoint {
  key: string; // yyyy-MM
  label: string; // "Dec"
  value_cents: number;
  wins: number;
}

/** Last `months` calendar months (oldest → newest) in the workspace timezone, zero-filled. */
export function buildMonthSeries(rows: MonthlyRow[], months: number, timezone: string, now: Date = new Date()): MonthPoint[] {
  const [y, m] = formatInTimeZone(now, timezone, "yyyy-MM").split("-").map(Number) as [number, number];
  const totals = new Map<string, { v: number; n: number }>();
  for (const r of rows) {
    const key = String(r.month).slice(0, 7);
    const cur = totals.get(key) ?? { v: 0, n: 0 };
    cur.v += Number(r.value_cents);
    cur.n += Number(r.wins_count);
    totals.set(key, cur);
  }
  const out: MonthPoint[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(y, m - 1 - i, 15));
    const key = d.toISOString().slice(0, 7);
    const t = totals.get(key);
    out.push({ key, label: formatInTimeZone(d, "UTC", "MMM"), value_cents: t?.v ?? 0, wins: t?.n ?? 0 });
  }
  return out;
}

export interface OverviewKpis {
  live_jobs: number;
  crews_on_site: number;
  new_leads_7d: number;
  new_leads_prev_7d: number;
  open_pipeline_count: number;
  open_pipeline_cents: number;
  won_this_month_cents: number;
  won_same_time_last_month_cents: number;
  missed_calls_saved: number;
  avg_first_reply_seconds: number | null;
  automations_on: number;
  automations_total: number;
  runs_this_month: number;
}

export const EMPTY_KPIS: OverviewKpis = {
  live_jobs: 0,
  crews_on_site: 0,
  new_leads_7d: 0,
  new_leads_prev_7d: 0,
  open_pipeline_count: 0,
  open_pipeline_cents: 0,
  won_this_month_cents: 0,
  won_same_time_last_month_cents: 0,
  missed_calls_saved: 0,
  avg_first_reply_seconds: null,
  automations_on: 0,
  automations_total: 0,
  runs_this_month: 0,
};

export const RANGES = [3, 6, 12] as const;
export type Range = (typeof RANGES)[number];
export function parseRange(v: string | undefined): Range {
  const n = Number(v);
  return (RANGES as readonly number[]).includes(n) ? (n as Range) : 6;
}
