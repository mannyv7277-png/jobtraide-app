import Link from "next/link";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DivisionDonut } from "@/components/overview/division-donut";
import { KpiGrid } from "@/components/overview/kpi-grid";
import { OnSiteToday, type OnSiteRow } from "@/components/overview/on-site-today";
import { RecordWinDialog } from "@/components/overview/record-win-dialog";
import { RevenueWonChart } from "@/components/overview/revenue-won-chart";
import { SupervisorFeed, type FeedItem } from "@/components/overview/supervisor-feed";
import { agentColor } from "@/config/agents";
import { createClient } from "@/lib/supabase/server";
import { greetingFor, headerDate, workspaceToday } from "@/lib/tenant/format";
import { canEditMoney, requireWorkspace } from "@/lib/tenant/server";
import { term } from "@/lib/tenant/terminology";
import { buildMonthSeries, EMPTY_KPIS, parseRange, type OverviewKpis } from "@/lib/metrics/overview";

export default async function OverviewPage({ searchParams }: { searchParams: Promise<{ range?: string; division?: string }> }) {
  const sp = await searchParams;
  const session = await requireWorkspace();
  const ws = session.workspace;
  const range = parseRange(sp.range);
  const division = ws.divisions.some((d) => d.key === sp.division) ? sp.division! : null;
  const supabase = await createClient();
  const now = new Date();
  const today = workspaceToday(ws.timezone, now);

  let revenueQ = supabase.from("v_revenue_won_monthly").select("month, value_cents, wins_count").eq("workspace_id", ws.id);
  if (division) revenueQ = revenueQ.eq("division_key", division);

  const [revenue, byDivision, kpis, counts, decisions, activity, agents, assignments] = await Promise.all([
    revenueQ,
    supabase.from("v_value_by_division").select("division_key, value_cents").eq("workspace_id", ws.id),
    supabase.rpc("get_overview_kpis", { p_workspace_id: ws.id, p_division: division ?? undefined }),
    supabase.rpc("get_sidebar_counts", { p_workspace_id: ws.id }),
    supabase
      .from("supervisor_decisions")
      .select("id, title, detail, created_at, agent_id")
      .eq("workspace_id", ws.id)
      .order("created_at", { ascending: false })
      .limit(8),
    supabase
      .from("activity_logs")
      .select("id, summary, action, created_at, actor_agent_id")
      .eq("workspace_id", ws.id)
      .order("created_at", { ascending: false })
      .limit(8),
    supabase.from("agents").select("id, name, color, icon, status").eq("workspace_id", ws.id),
    supabase
      .from("job_assignments")
      .select("job_id, field_member_id, jobs(id, title, progress_pct, division_key), field_team_members(full_name, crew_name, role_title)")
      .eq("workspace_id", ws.id)
      .eq("work_date", today),
  ]);

  const k: OverviewKpis = { ...EMPTY_KPIS, ...((kpis.data ?? {}) as Partial<OverviewKpis>) };
  const c = (counts.data ?? {}) as Record<string, number>;
  const thingsNeedYou = (c.approvals_pending ?? 0) + (c.tasks_overdue ?? 0) + (c.quotes_in_review ?? 0) + (c.enquiries_unread ?? 0);
  const agentById = new Map((agents.data ?? []).map((a) => [a.id, a]));
  const agentsWorking = (agents.data ?? []).filter((a) => a.status === "working").length;

  const feed: FeedItem[] = [
    ...(decisions.data ?? []).map((d) => ({
      id: `d-${d.id}`,
      title: d.title,
      detail: d.detail,
      at: d.created_at,
      agent: d.agent_id ? agentById.get(d.agent_id) : undefined,
    })),
    ...(activity.data ?? []).map((a) => ({
      id: `a-${a.id}`,
      title: a.summary,
      detail: null,
      at: a.created_at,
      agent: a.actor_agent_id ? agentById.get(a.actor_agent_id) : undefined,
    })),
  ]
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 8)
    .map((f) => ({ ...f, agent: f.agent ? { name: f.agent.name, icon: f.agent.icon, color: agentColor(f.agent.color) } : undefined }));

  // On site today: one row per job with the crew working it
  const onSite = new Map<string, OnSiteRow>();
  for (const a of assignments.data ?? []) {
    const job = a.jobs as unknown as { id: string; title: string; progress_pct: number; division_key: string | null } | null;
    const member = a.field_team_members as unknown as { full_name: string; crew_name: string | null; role_title: string | null } | null;
    if (!job) continue;
    const row = onSite.get(job.id) ?? {
      jobId: job.id,
      title: job.title,
      crew: member?.crew_name ?? null,
      lead: null,
      progress: job.progress_pct,
      divisionKey: job.division_key,
    };
    if (member?.role_title === "Crew lead" || !row.lead) row.lead = member?.full_name ?? row.lead;
    onSite.set(job.id, row);
  }

  const series = buildMonthSeries((revenue.data ?? []) as never, 12, ws.timezone, now);
  const firstName = (session.memberships.find((m) => m.workspace_id === ws.id)?.display_name || session.profile.full_name || "there").split(" ")[0];
  const divisionLabel = division ? ws.divisions.find((d) => d.key === division)?.label : null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            Good {greetingFor(now, ws.timezone)}, {firstName}
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            {headerDate(now, ws.timezone)} · {thingsNeedYou} {thingsNeedYou === 1 ? "thing needs" : "things need"} you
            {divisionLabel ? (
              <>
                {" · "}
                <span className="font-medium text-ink">{divisionLabel}</span>{" "}
                <Link href={`/overview?range=${range}`} className="text-brand-primary hover:underline">
                  clear filter
                </Link>
              </>
            ) : null}
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" asChild>
            <Link href="/activity-log">Activity log</Link>
          </Button>
          {canEditMoney(session.role) ? (
            <RecordWinDialog divisions={ws.divisions} currency={ws.currency} today={today}>
              <Button>
                <Plus /> Record a win
              </Button>
            </RecordWinDialog>
          ) : null}
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <RevenueWonChart series={series} range={range} division={division} fmt={{ currency: ws.currency, locale: ws.locale, timezone: ws.timezone }} />
        </div>
        <DivisionDonut
          divisions={ws.divisions}
          rows={(byDivision.data ?? []).map((r) => ({ division_key: r.division_key, value_cents: Number(r.value_cents) }))}
          active={division}
          range={range}
          fmt={{ currency: ws.currency, locale: ws.locale, timezone: ws.timezone }}
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <KpiGrid kpis={k} fmt={{ currency: ws.currency, locale: ws.locale, timezone: ws.timezone }} fieldTeamLabel={term(ws.terminology, "field_team")} />
        </div>
        <SupervisorFeed workspaceId={ws.id} items={feed} agentsWorking={agentsWorking} runsThisMonth={k.runs_this_month} />
      </div>

      <OnSiteToday rows={[...onSite.values()]} fieldTeamLabel={term(ws.terminology, "field_team")} jobLabel={term(ws.terminology, "job")} />
    </div>
  );
}
