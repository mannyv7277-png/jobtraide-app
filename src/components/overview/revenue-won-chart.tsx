"use client";
import Link from "next/link";
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis } from "recharts";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { formatMoney, formatMoneyCompact } from "@/lib/tenant/format";
import type { FormatContext } from "@/lib/tenant/types";
import { RANGES, type MonthPoint, type Range } from "@/lib/metrics/overview";
import { cn } from "@/lib/utils";

export function RevenueWonChart({ series, range, division, fmt }: { series: MonthPoint[]; range: Range; division: string | null; fmt: FormatContext }) {
  const data = series.slice(-range);
  const total = data.reduce((s, p) => s + p.value_cents, 0);
  const wins = data.reduce((s, p) => s + p.wins, 0);
  const qs = (r: number) => `/overview?range=${r}${division ? `&division=${encodeURIComponent(division)}` : ""}`;

  return (
    <Card className="h-full">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <CardTitle>Contract value won</CardTitle>
          <p className="mt-2 text-3xl font-semibold tracking-tight tabular-nums" data-testid="revenue-total">
            {formatMoney(total, fmt)}
          </p>
          <CardDescription className="mt-1">
            {fmt.currency} {formatMoneyCompact(total, fmt)} from {wins} {wins === 1 ? "job" : "jobs"} in the last {range} months
          </CardDescription>
        </div>
        <div className="flex rounded-full bg-slate-100 p-1 text-xs font-medium" role="tablist" aria-label="Range">
          {RANGES.map((r) => (
            <Link
              key={r}
              href={qs(r)}
              scroll={false}
              role="tab"
              aria-selected={r === range}
              className={cn("rounded-full px-3 py-1.5 text-ink-muted", r === range && "bg-white text-ink shadow-sm")}
            >
              {r} months
            </Link>
          ))}
        </div>
      </div>
      <div className="mt-4 h-64 xl:h-80">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 4, left: 4, bottom: 0 }}>
            <defs>
              <linearGradient id="barGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--brand-chart-3)" />
                <stop offset="100%" stopColor="var(--brand-chart-1)" />
              </linearGradient>
              <linearGradient id="barGradientStrong" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--brand-chart-4)" />
                <stop offset="100%" stopColor="var(--brand-chart-2)" />
              </linearGradient>
            </defs>
            <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: "var(--ink-muted)" }} />
            <Tooltip
              cursor={{ fill: "rgba(15,23,42,0.04)" }}
              contentStyle={{ borderRadius: 12, border: "1px solid #e2e8f0", fontSize: 12 }}
              formatter={(v) => [formatMoney(Number(v), fmt), "Won"]}
            />
            <Bar dataKey="value_cents" radius={[10, 10, 4, 4]} maxBarSize={48}>
              {data.map((p, i) => (
                <Cell key={p.key} fill={i === data.length - 1 ? "url(#barGradientStrong)" : "url(#barGradient)"} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}
