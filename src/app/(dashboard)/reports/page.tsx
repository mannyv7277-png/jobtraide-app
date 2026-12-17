import { ChevronLeft, ChevronRight, Download } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { buildMonthlyReport, currentMonth, shiftMonth } from "@/lib/reports";
import { createClient } from "@/lib/supabase/server";
import { formatMoney } from "@/lib/tenant/format";
import { canEditMoney, requireWorkspace } from "@/lib/tenant/server";
import { term } from "@/lib/tenant/terminology";

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

function Stat({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <Card>
      <p className="text-xs font-medium uppercase tracking-wide text-ink-muted">{label}</p>
      <p className="mt-1 text-2xl font-semibold text-ink">{value}</p>
      {detail ? <p className="mt-1 text-xs text-ink-muted">{detail}</p> : null}
    </Card>
  );
}

function Table({ caption, head, rows, empty }: { caption: string; head: string[]; rows: (string | number)[][]; empty: string }) {
  if (!rows.length) return <p className="text-sm text-ink-muted">{empty}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-ink-muted">
            {head.map((h, i) => (
              <th key={i} scope="col" className={`py-2 font-medium ${i ? "text-right" : ""}`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-slate-100 last:border-0">
              {r.map((c, j) => (
                <td key={j} className={`py-2 ${j ? "text-right tabular-nums text-ink" : "text-ink"}`}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Monthly summary (spec /reports) with CSV export. Months are in the workspace's timezone. */
export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const { workspace: ws, role } = await requireWorkspace();
  if (!canEditMoney(role)) redirect("/overview");
  const sp = await searchParams;
  const thisMonth = currentMonth(ws.timezone);
  const month = sp.month && MONTH.test(sp.month) && sp.month <= thisMonth ? sp.month : thisMonth;
  const supabase = await createClient();
  const rep = await buildMonthlyReport(supabase, { id: ws.id, timezone: ws.timezone, divisions: ws.divisions }, month);
  const money = (c: number) => formatMoney(c, ws);
  const siteVisit = term(ws.terminology, "site_visit");
  const quote = term(ws.terminology, "quote");
  const pctText = (v: number | null) => (v == null ? "—" : `${v}%`);
  const hours = (m: number) => (m >= 60 ? `${Math.round((m / 60) * 10) / 10} h` : `${m} min`);
  const usd = (micros: number) => `$${(micros / 1_000_000).toFixed(2)}`;
  const nav = "inline-flex size-9 items-center justify-center rounded-full bg-white text-ink shadow-sm hover:bg-slate-50";

  return (
    <div className="space-y-5">
      <PageHeader
        title="Reports"
        description={`Monthly summary for ${rep.label}.`}
        actions={
          <>
            <Link href={`/reports?month=${shiftMonth(month, -1)}`} className={nav} aria-label="Previous month">
              <ChevronLeft className="size-4" />
            </Link>
            {month < thisMonth ? (
              <Link href={`/reports?month=${shiftMonth(month, 1)}`} className={nav} aria-label="Next month">
                <ChevronRight className="size-4" />
              </Link>
            ) : (
              <span className={`${nav} opacity-40`} aria-hidden>
                <ChevronRight className="size-4" />
              </span>
            )}
            <a
              href={`/api/reports/export?month=${month}`}
              className="inline-flex h-9 items-center gap-2 rounded-full bg-slate-950 px-4 text-sm font-medium text-white hover:bg-slate-800"
            >
              <Download className="size-4" /> Export CSV
            </a>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="New leads" value={String(rep.leads.total)} detail={`${rep.leads.bySource.length} sources`} />
        <Stat
          label={`Converted to ${siteVisit.toLowerCase()}`}
          value={pctText(rep.siteVisits.rate)}
          detail={`${rep.siteVisits.converted} of ${rep.siteVisits.leads} leads`}
        />
        <Stat
          label={`${quote} win rate`}
          value={pctText(rep.quotes.winRate)}
          detail={`${rep.quotes.accepted} accepted · ${rep.quotes.declined + rep.quotes.expired} lost`}
        />
        <Stat label="Revenue won" value={money(rep.revenue.totalCents)} detail={`${rep.revenue.wins} wins · ${money(rep.payments.receivedCents)} collected`} />
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <Card>
          <CardTitle>Leads by source</CardTitle>
          <CardDescription className="mb-3">Where this month&apos;s enquiries came from.</CardDescription>
          <Table
            caption="Leads by source"
            head={["Source", "Leads", "Share"]}
            rows={rep.leads.bySource.map((s) => [s.source.replace(/_/g, " "), s.count, `${Math.round((s.count / rep.leads.total) * 100)}%`])}
            empty="No leads this month."
          />
        </Card>
        <Card>
          <CardTitle>Revenue by division</CardTitle>
          <CardDescription className="mb-3">Wins recorded this month.</CardDescription>
          <Table
            caption="Revenue by division"
            head={["Division", "Wins", "Value"]}
            rows={rep.revenue.byDivision.map((d) => [d.label, d.wins, money(d.cents)])}
            empty="No wins recorded this month."
          />
        </Card>
        <Card>
          <CardTitle>{quote}s</CardTitle>
          <CardDescription className="mb-3">Sent this month, and decided this month.</CardDescription>
          <Table
            caption={`${quote} outcomes`}
            head={["", "Count", "Value"]}
            rows={[
              ["Sent", rep.quotes.sent, "—"],
              ["Accepted", rep.quotes.accepted, money(rep.quotes.acceptedValueCents)],
              ["Declined", rep.quotes.declined, "—"],
              ["Expired", rep.quotes.expired, "—"],
            ]}
            empty=""
          />
        </Card>
        <Card>
          <CardTitle>Automation ROI</CardTitle>
          <CardDescription className="mb-3">
            {rep.automations.runs} successful runs saved about {hours(rep.automations.minutesSaved)} of office time.
          </CardDescription>
          <Table
            caption="Automation runs and time saved"
            head={["Automation", "Runs", "Time saved"]}
            rows={rep.automations.byAutomation.map((a) => [a.name, a.runs, hours(a.minutesSaved)])}
            empty="No automation runs this month."
          />
        </Card>
        <Card className="xl:col-span-2">
          <CardTitle>AI usage and cost</CardTitle>
          <CardDescription className="mb-3">
            {rep.ai.calls} AI calls · {(rep.ai.inputTokens + rep.ai.outputTokens).toLocaleString(ws.locale)} tokens · {usd(rep.ai.costMicros)} (USD)
          </CardDescription>
          <Table
            caption="AI cost by agent"
            head={["Agent", "Calls", "Cost (USD)"]}
            rows={rep.ai.byAgent.map((a) => [a.agent, a.calls, usd(a.costMicros)])}
            empty="No AI usage this month."
          />
        </Card>
      </div>
    </div>
  );
}
