import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { addMonths, format } from "date-fns";
import { fromZonedTime, formatInTimeZone } from "date-fns-tz";
import type { Database } from "@/types/database";

/**
 * Monthly report (spec /reports): leads by source, conversion to site visit, quote win rate,
 * revenue by division, automation ROI and AI usage/cost, for one calendar month in the workspace's
 * timezone. Pass the signed-in user's client so RLS scopes every query to their workspace.
 */
type Client = SupabaseClient<Database>;

export interface ReportWorkspace {
  id: string;
  timezone: string;
  divisions: { key: string; label: string }[];
}

export interface MonthlyReport {
  month: string; // YYYY-MM
  label: string; // "December 2026"
  range: { from: string; to: string };
  leads: { total: number; bySource: { source: string; count: number }[] };
  siteVisits: { leads: number; converted: number; rate: number | null };
  quotes: { sent: number; accepted: number; declined: number; expired: number; winRate: number | null; acceptedValueCents: number };
  revenue: { totalCents: number; wins: number; byDivision: { key: string; label: string; cents: number; wins: number }[] };
  payments: { receivedCents: number; count: number };
  automations: { runs: number; minutesSaved: number; byAutomation: { key: string; name: string; runs: number; minutesSaved: number }[] };
  ai: { costMicros: number; inputTokens: number; outputTokens: number; calls: number; byAgent: { agent: string; costMicros: number; calls: number }[] };
}

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

export function currentMonth(timezone: string, now = new Date()): string {
  return formatInTimeZone(now, timezone, "yyyy-MM");
}

/** [from, to) for a month in the workspace timezone, as UTC ISO strings, plus date bounds. */
export function monthRange(month: string, timezone: string) {
  if (!MONTH.test(month)) throw new Error("Month must look like 2026-12");
  const start = new Date(`${month}-01T00:00:00`);
  const next = addMonths(start, 1);
  const fromDate = `${month}-01`;
  const toDate = format(next, "yyyy-MM-dd");
  return {
    from: fromZonedTime(`${fromDate}T00:00:00`, timezone).toISOString(),
    to: fromZonedTime(`${toDate}T00:00:00`, timezone).toISOString(),
    fromDate,
    toDate,
    label: format(start, "MMMM yyyy"),
  };
}

export function shiftMonth(month: string, delta: number): string {
  return format(addMonths(new Date(`${month}-01T00:00:00`), delta), "yyyy-MM");
}

const pct = (n: number, d: number) => (d > 0 ? Math.round((n / d) * 1000) / 10 : null);

function tally<T>(rows: T[], key: (r: T) => string, value: (r: T) => number = () => 1) {
  const m = new Map<string, number>();
  for (const r of rows) m.set(key(r), (m.get(key(r)) ?? 0) + value(r));
  return m;
}

/** Page through a query (PostgREST caps responses at 1000 rows). */
async function all<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; ; i += 1000) {
    const { data, error } = await page(i, i + 999);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < 1000) return out;
  }
}

export async function buildMonthlyReport(client: Client, ws: ReportWorkspace, month: string): Promise<MonthlyReport> {
  const r = monthRange(month, ws.timezone);
  const inRange = <Q extends { gte: (c: string, v: string) => Q; lt: (c: string, v: string) => Q }>(q: Q, col: string) => q.gte(col, r.from).lt(col, r.to);

  const [enquiries, quotes, wins, payments, runs, automations, usage, agents] = await Promise.all([
    all((a, b) =>
      inRange(client.from("enquiries").select("id, contacts(source), appointments(kind, status)").eq("workspace_id", ws.id), "created_at")
        .order("id")
        .range(a, b),
    ),
    all((a, b) =>
      client
        .from("quotes")
        .select("id, status, total_cents, sent_at, decided_at")
        .eq("workspace_id", ws.id)
        .or(`and(sent_at.gte.${r.from},sent_at.lt.${r.to}),and(decided_at.gte.${r.from},decided_at.lt.${r.to})`)
        .order("id")
        .range(a, b),
    ),
    all((a, b) =>
      client
        .from("wins")
        .select("id, division_key, value_cents")
        .eq("workspace_id", ws.id)
        .gte("won_on", r.fromDate)
        .lt("won_on", r.toDate)
        .order("id")
        .range(a, b),
    ),
    all((a, b) => inRange(client.from("payments").select("id, amount_cents").eq("workspace_id", ws.id), "received_at").order("id").range(a, b)),
    all((a, b) =>
      inRange(client.from("workflow_runs").select("id, automation_id").eq("workspace_id", ws.id).eq("status", "succeeded").eq("is_dry_run", false), "started_at")
        .order("id")
        .range(a, b),
    ),
    client.from("automations").select("id, key, name, minutes_saved_per_run").eq("workspace_id", ws.id).then((x) => x.data ?? []),
    all((a, b) =>
      inRange(client.from("ai_usage").select("id, agent_id, cost_usd_micros, input_tokens, output_tokens").eq("workspace_id", ws.id), "created_at")
        .order("id")
        .range(a, b),
    ),
    client.from("agents").select("id, name").eq("workspace_id", ws.id).then((x) => x.data ?? []),
  ]);

  // Leads by source.
  const sourceOf = (e: (typeof enquiries)[number]) => ((e.contacts as { source?: string | null } | null)?.source || "unknown").toLowerCase();
  const bySource = [...tally(enquiries, sourceOf)].map(([source, count]) => ({ source, count })).sort((a, b) => b.count - a.count || a.source.localeCompare(b.source));

  // Conversion to site visit: this month's leads with a site visit booked (not cancelled).
  const converted = enquiries.filter((e) =>
    ((e.appointments ?? []) as { kind: string; status: string }[]).some((ap) => ap.kind === "site_visit" && ap.status !== "cancelled"),
  ).length;

  // Quote win rate: quotes decided this month (accepted vs declined/expired).
  const decided = quotes.filter((q) => q.decided_at && q.decided_at >= r.from && q.decided_at < r.to);
  const accepted = decided.filter((q) => q.status === "accepted");
  const declined = decided.filter((q) => q.status === "declined").length;
  const expired = decided.filter((q) => q.status === "expired").length;
  const sent = quotes.filter((q) => q.sent_at && q.sent_at >= r.from && q.sent_at < r.to).length;

  // Revenue by division (wins), labels from the workspace's divisions.
  const label = (key: string) => ws.divisions.find((d) => d.key === key)?.label ?? (key === "none" ? "Unassigned" : key);
  const winCents = tally(wins, (w) => w.division_key ?? "none", (w) => Number(w.value_cents));
  const winCount = tally(wins, (w) => w.division_key ?? "none");
  const byDivision = [...winCents].map(([key, cents]) => ({ key, label: label(key), cents, wins: winCount.get(key) ?? 0 })).sort((a, b) => b.cents - a.cents);

  // Automation ROI: successful live runs × minutes saved per run.
  const autoById = new Map(automations.map((a) => [a.id, a]));
  const runsBy = tally(
    runs.filter((x) => x.automation_id && autoById.has(x.automation_id)),
    (x) => x.automation_id!,
  );
  const byAutomation = [...runsBy]
    .map(([id, n]) => {
      const a = autoById.get(id)!;
      return { key: a.key, name: a.name, runs: n, minutesSaved: n * a.minutes_saved_per_run };
    })
    .sort((a, b) => b.minutesSaved - a.minutesSaved || a.name.localeCompare(b.name));

  // AI usage and cost.
  const agentName = new Map(agents.map((a) => [a.id, a.name]));
  const aiCost = tally(usage, (u) => u.agent_id ?? "other", (u) => Number(u.cost_usd_micros));
  const aiCalls = tally(usage, (u) => u.agent_id ?? "other");
  const byAgent = [...aiCost]
    .map(([id, costMicros]) => ({ agent: agentName.get(id) ?? "Other", costMicros, calls: aiCalls.get(id) ?? 0 }))
    .sort((a, b) => b.costMicros - a.costMicros);

  return {
    month,
    label: r.label,
    range: { from: r.from, to: r.to },
    leads: { total: enquiries.length, bySource },
    siteVisits: { leads: enquiries.length, converted, rate: pct(converted, enquiries.length) },
    quotes: {
      sent,
      accepted: accepted.length,
      declined,
      expired,
      winRate: pct(accepted.length, accepted.length + declined + expired),
      acceptedValueCents: accepted.reduce((s, q) => s + Number(q.total_cents), 0),
    },
    revenue: { totalCents: wins.reduce((s, w) => s + Number(w.value_cents), 0), wins: wins.length, byDivision },
    payments: { receivedCents: payments.reduce((s, p) => s + Number(p.amount_cents), 0), count: payments.length },
    automations: { runs: byAutomation.reduce((s, a) => s + a.runs, 0), minutesSaved: byAutomation.reduce((s, a) => s + a.minutesSaved, 0), byAutomation },
    ai: {
      costMicros: usage.reduce((s, u) => s + Number(u.cost_usd_micros), 0),
      inputTokens: usage.reduce((s, u) => s + Number(u.input_tokens), 0),
      outputTokens: usage.reduce((s, u) => s + Number(u.output_tokens), 0),
      calls: usage.length,
      byAgent,
    },
  };
}

function csvCell(v: string | number | null): string {
  const s = v == null ? "" : String(v);
  // Neutralize spreadsheet formulas, then quote.
  const safe = /^[=+\-@\t\r]/.test(s) && typeof v === "string" ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** One CSV with a section column, so it opens cleanly in a spreadsheet. Money in major units. */
export function reportToCsv(rep: MonthlyReport, currency: string, terms: { site_visit: string; quote: string }): string {
  const money = (c: number) => (c / 100).toFixed(2);
  const rows: (string | number | null)[][] = [["section", "item", "value", "detail"]];
  rows.push(["summary", "month", rep.month, rep.label]);
  rows.push(["summary", "currency", currency, ""]);
  rows.push(["leads", "total", rep.leads.total, ""]);
  for (const s of rep.leads.bySource) rows.push(["leads_by_source", s.source, s.count, ""]);
  rows.push([`conversion_to_${terms.site_visit.toLowerCase().replace(/\s+/g, "_")}`, "converted", rep.siteVisits.converted, `${rep.siteVisits.rate ?? ""}%`]);
  rows.push([`${terms.quote.toLowerCase()}s`, "sent", rep.quotes.sent, ""]);
  rows.push([`${terms.quote.toLowerCase()}s`, "accepted", rep.quotes.accepted, money(rep.quotes.acceptedValueCents)]);
  rows.push([`${terms.quote.toLowerCase()}s`, "declined", rep.quotes.declined, ""]);
  rows.push([`${terms.quote.toLowerCase()}s`, "expired", rep.quotes.expired, ""]);
  rows.push([`${terms.quote.toLowerCase()}s`, "win_rate_pct", rep.quotes.winRate, ""]);
  rows.push(["revenue", "total", money(rep.revenue.totalCents), `${rep.revenue.wins} wins`]);
  for (const d of rep.revenue.byDivision) rows.push(["revenue_by_division", d.label, money(d.cents), `${d.wins} wins`]);
  rows.push(["payments", "received", money(rep.payments.receivedCents), `${rep.payments.count} payments`]);
  rows.push(["automations", "runs", rep.automations.runs, `${rep.automations.minutesSaved} minutes saved`]);
  for (const a of rep.automations.byAutomation) rows.push(["automation_roi", a.name, a.runs, `${a.minutesSaved} minutes saved`]);
  rows.push(["ai_usage", "cost_usd", (rep.ai.costMicros / 1_000_000).toFixed(4), `${rep.ai.calls} calls`]);
  rows.push(["ai_usage", "tokens", rep.ai.inputTokens + rep.ai.outputTokens, `${rep.ai.inputTokens} in / ${rep.ai.outputTokens} out`]);
  for (const a of rep.ai.byAgent) rows.push(["ai_usage_by_agent", a.agent, (a.costMicros / 1_000_000).toFixed(4), `${a.calls} calls`]);
  return rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
