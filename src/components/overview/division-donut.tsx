"use client";
import { useRouter } from "next/navigation";
import { Cell, Pie, PieChart, ResponsiveContainer } from "recharts";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { DIVISION_COLORS } from "@/config/trade-presets/common";
import type { Division } from "@/config/trade-presets/types";
import { formatMoneyCompact } from "@/lib/tenant/format";
import type { FormatContext } from "@/lib/tenant/types";
import { cn } from "@/lib/utils";

export function DivisionDonut({
  divisions,
  rows,
  active,
  range,
  fmt,
}: {
  divisions: Division[];
  rows: { division_key: string | null; value_cents: number }[];
  active: string | null;
  range: number;
  fmt: FormatContext;
}) {
  const router = useRouter();
  const byKey = new Map<string, number>();
  for (const r of rows) byKey.set(r.division_key ?? "_other", (byKey.get(r.division_key ?? "_other") ?? 0) + r.value_cents);
  const data = divisions.map((d, i) => ({
    key: d.key,
    label: d.label,
    color: d.color ?? DIVISION_COLORS[i % DIVISION_COLORS.length]!,
    value: byKey.get(d.key) ?? 0,
  }));
  const other = [...byKey.entries()].filter(([k]) => !divisions.some((d) => d.key === k)).reduce((s, [, v]) => s + v, 0);
  if (other) data.push({ key: "_other", label: "Other", color: "#CBD5E1", value: other });
  const total = data.reduce((s, d) => s + d.value, 0);

  const select = (key: string) => {
    if (key === "_other") return;
    const next = active === key ? "" : `&division=${encodeURIComponent(key)}`;
    router.push(`/overview?range=${range}${next}`, { scroll: false });
  };

  return (
    <Card className="h-full">
      <CardTitle>Value by division</CardTitle>
      <CardDescription className="mt-1">Last 12 months. Click a division to filter.</CardDescription>
      <div className="relative mx-auto mt-2 h-44 w-44">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data.filter((d) => d.value > 0)}
              dataKey="value"
              nameKey="label"
              cx="50%"
              cy="50%"
              innerRadius={62}
              outerRadius={86}
              paddingAngle={2}
              stroke="none"
              isAnimationActive={false}
              onClick={(d) => select((d.payload as { key: string }).key)}
              className="cursor-pointer"
            >
              {data
                .filter((d) => d.value > 0)
                .map((d) => (
                  <Cell key={d.key} fill={d.color} opacity={active && active !== d.key ? 0.3 : 1} />
                ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-xl font-semibold tabular-nums">{formatMoneyCompact(total, fmt)}</span>
          <span className="text-xs text-ink-muted">total</span>
        </div>
      </div>
      <ul className="mt-3 space-y-1">
        {data.map((d) => (
          <li key={d.key}>
            <button
              onClick={() => select(d.key)}
              aria-pressed={active === d.key}
              className={cn(
                "flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-sm hover:bg-slate-50",
                active === d.key && "bg-slate-100 font-medium",
                active && active !== d.key && "opacity-60",
              )}
            >
              <span className="size-2.5 shrink-0 rounded-full" style={{ background: d.color }} />
              <span className="flex-1 truncate">{d.label}</span>
              <span className="tabular-nums text-ink-muted">{formatMoneyCompact(d.value, fmt)}</span>
            </button>
          </li>
        ))}
      </ul>
    </Card>
  );
}
