import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { Card } from "@/components/ui/card";
import { monthRange, shiftMonth } from "@/lib/reports";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "@/lib/tenant/server";

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const PLATFORM_TZ = process.env.PLATFORM_TIMEZONE || "UTC";

/** Platform admin: AI calls, tokens and cost per workspace for a month (spec 22, Phase 4). */
export default async function AdminUsagePage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const session = await getSession();
  if (!session?.profile.is_platform_admin) redirect("/overview");
  const sp = await searchParams;
  const thisMonth = new Intl.DateTimeFormat("en-CA", { timeZone: PLATFORM_TZ, year: "numeric", month: "2-digit" }).format(new Date()).slice(0, 7);
  const month = sp.month && MONTH.test(sp.month) && sp.month <= thisMonth ? sp.month : thisMonth;
  const r = monthRange(month, PLATFORM_TZ);
  const supabase = await createClient();
  const [{ data: usage, error }, { data: workspaces }] = await Promise.all([
    supabase.rpc("ai_usage_by_workspace", { p_from: r.from, p_to: r.to }),
    supabase.from("workspaces").select("id, name, slug, plan_name, suspended_at").order("name"),
  ]);
  const byWs = new Map((usage ?? []).map((u) => [u.workspace_id, u]));
  const rows = (workspaces ?? [])
    .map((w) => ({ ...w, u: byWs.get(w.id) }))
    .sort((a, b) => Number(b.u?.cost_usd_micros ?? 0) - Number(a.u?.cost_usd_micros ?? 0) || a.name.localeCompare(b.name));
  const total = (usage ?? []).reduce(
    (s, u) => ({ calls: s.calls + Number(u.calls), tokens: s.tokens + Number(u.input_tokens) + Number(u.output_tokens), cost: s.cost + Number(u.cost_usd_micros) }),
    { calls: 0, tokens: 0, cost: 0 },
  );
  const usd = (micros: number) => `$${(micros / 1_000_000).toFixed(2)}`;
  const nav = "inline-flex size-9 items-center justify-center rounded-full bg-white text-ink shadow-sm hover:bg-slate-50";

  return (
    <div className="space-y-5">
      <PageHeader
        title="AI usage and cost"
        description={`${r.label} (${PLATFORM_TZ}). Costs are what the platform pays the model provider, in USD.`}
        actions={
          <>
            <Link href={`/admin/usage?month=${shiftMonth(month, -1)}`} className={nav} aria-label="Previous month">
              <ChevronLeft className="size-4" />
            </Link>
            {month < thisMonth ? (
              <Link href={`/admin/usage?month=${shiftMonth(month, 1)}`} className={nav} aria-label="Next month">
                <ChevronRight className="size-4" />
              </Link>
            ) : null}
          </>
        }
      />
      {error ? <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">Couldn&apos;t load usage: {error.message}</p> : null}
      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <p className="text-xs font-medium uppercase tracking-wide text-ink-muted">Total cost</p>
          <p className="mt-1 text-2xl font-semibold text-ink">{usd(total.cost)}</p>
        </Card>
        <Card>
          <p className="text-xs font-medium uppercase tracking-wide text-ink-muted">AI calls</p>
          <p className="mt-1 text-2xl font-semibold text-ink">{total.calls.toLocaleString("en-US")}</p>
        </Card>
        <Card>
          <p className="text-xs font-medium uppercase tracking-wide text-ink-muted">Tokens</p>
          <p className="mt-1 text-2xl font-semibold text-ink">{total.tokens.toLocaleString("en-US")}</p>
        </Card>
      </div>
      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[640px] text-sm">
          <caption className="sr-only">AI usage per workspace</caption>
          <thead>
            <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-ink-muted">
              <th scope="col" className="px-4 py-3 font-medium">Workspace</th>
              <th scope="col" className="px-4 py-3 text-right font-medium">Calls</th>
              <th scope="col" className="px-4 py-3 text-right font-medium">Input tokens</th>
              <th scope="col" className="px-4 py-3 text-right font-medium">Output tokens</th>
              <th scope="col" className="px-4 py-3 text-right font-medium">Cost</th>
              <th scope="col" className="px-4 py-3 text-right font-medium">Share</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((w) => (
              <tr key={w.id} className="border-b border-slate-100 last:border-0">
                <td className="px-4 py-3">
                  <p className="font-medium text-ink">{w.name}</p>
                  <p className="text-xs text-ink-muted">
                    {w.slug} · {w.plan_name}
                    {w.suspended_at ? " · suspended" : ""}
                  </p>
                </td>
                <td className="px-4 py-3 text-right tabular-nums">{Number(w.u?.calls ?? 0).toLocaleString("en-US")}</td>
                <td className="px-4 py-3 text-right tabular-nums">{Number(w.u?.input_tokens ?? 0).toLocaleString("en-US")}</td>
                <td className="px-4 py-3 text-right tabular-nums">{Number(w.u?.output_tokens ?? 0).toLocaleString("en-US")}</td>
                <td className="px-4 py-3 text-right font-medium tabular-nums">{usd(Number(w.u?.cost_usd_micros ?? 0))}</td>
                <td className="px-4 py-3 text-right tabular-nums text-ink-muted">
                  {total.cost ? `${Math.round((Number(w.u?.cost_usd_micros ?? 0) / total.cost) * 100)}%` : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
