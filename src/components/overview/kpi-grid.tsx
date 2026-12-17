import { ArrowDownRight, ArrowUpRight, Bot, Clock, HardHat, PhoneMissed, TrendingUp, Trophy, Wallet } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { formatMoney, formatMoneyCompact, formatSeconds, percentChange } from "@/lib/tenant/format";
import type { FormatContext } from "@/lib/tenant/types";
import type { OverviewKpis } from "@/lib/metrics/overview";

function Tile({
  icon: I,
  tint,
  label,
  value,
  sub,
  chip,
}: {
  icon: LucideIcon;
  tint: string;
  label: string;
  value: string;
  sub: string;
  chip?: React.ReactNode;
}) {
  return (
    <div className="card flex flex-col gap-3 p-4" data-testid={`kpi-${label.toLowerCase().replace(/\s+/g, "-")}`}>
      <div className="flex items-center justify-between">
        <span className="flex size-9 items-center justify-center rounded-xl" style={{ background: `${tint}1A`, color: tint }}>
          <I className="size-4" />
        </span>
        {chip}
      </div>
      <div>
        <p className="text-xs font-medium text-ink-muted">{label}</p>
        <p className="mt-0.5 text-2xl font-semibold tabular-nums tracking-tight">{value}</p>
        <p className="mt-0.5 text-xs text-ink-muted">{sub}</p>
      </div>
    </div>
  );
}

function ChangeChip({ pct }: { pct: number | null }) {
  if (pct === null) return <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">new</span>;
  const up = pct >= 0;
  const I = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span
      className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-xs font-medium ${up ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}
    >
      <I className="size-3" />
      {Math.abs(pct)}%
    </span>
  );
}

export function KpiGrid({ kpis: k, fmt, fieldTeamLabel }: { kpis: OverviewKpis; fmt: FormatContext; fieldTeamLabel: string }) {
  const crewWord = fieldTeamLabel.toLowerCase();
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <Tile icon={HardHat} tint="#1F5FE0" label="Live jobs" value={String(k.live_jobs)} sub={`${k.crews_on_site} ${crewWord} on site right now`} />
      <Tile
        icon={TrendingUp}
        tint="#12A3B5"
        label="New leads"
        value={String(k.new_leads_7d)}
        sub="last 7 days vs the 7 before"
        chip={<ChangeChip pct={percentChange(k.new_leads_7d, k.new_leads_prev_7d)} />}
      />
      <Tile
        icon={Wallet}
        tint="#7C5CFF"
        label="Open pipeline"
        value={String(k.open_pipeline_count)}
        sub={`worth ${formatMoneyCompact(k.open_pipeline_cents, fmt)}`}
      />
      <Tile
        icon={Trophy}
        tint="#22B573"
        label="Won this month"
        value={formatMoneyCompact(k.won_this_month_cents, fmt)}
        sub={`vs ${formatMoney(k.won_same_time_last_month_cents, fmt)} same time last month`}
      />
      <Tile icon={PhoneMissed} tint="#EF4444" label="Missed calls saved" value={String(k.missed_calls_saved)} sub="AI texted back in under 10s" />
      <Tile icon={Clock} tint="#F5A524" label="Avg first reply" value={formatSeconds(k.avg_first_reply_seconds)} sub="AI answers 24/7, even on site" />
      <div className="sm:col-span-2 lg:col-span-3">
        <div className="card flex items-center gap-3 p-4">
          <span className="flex size-9 items-center justify-center rounded-xl bg-brand-ai/10 text-brand-ai">
            <Bot className="size-4" />
          </span>
          <p className="text-sm">
            <span className="font-semibold">
              Automations live: {k.automations_on} of {k.automations_total}
            </span>
            <span className="text-ink-muted"> · {k.runs_this_month.toLocaleString(fmt.locale)} runs this month</span>
          </p>
        </div>
      </div>
    </div>
  );
}
