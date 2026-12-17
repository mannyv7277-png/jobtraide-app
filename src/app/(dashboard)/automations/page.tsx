import { agentColor } from "@/config/agents";
import { AutomationsGrid, type GridAutomation } from "@/components/automations/automations-grid";
import { createClient } from "@/lib/supabase/server";
import { formatMoneyCompact } from "@/lib/tenant/format";
import { canManage, requireWorkspace } from "@/lib/tenant/server";

/** Screen 3: the 18 automations, their switches and what they did this month. */
export default async function AutomationsPage() {
  const { workspace: ws, role } = await requireWorkspace();
  const supabase = await createClient();
  const monthStart = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1)).toISOString();
  const [{ data: automations }, { data: stats }, { data: runs }] = await Promise.all([
    supabase
      .from("automations")
      .select("id, key, name, description, category, icon, color, enabled, workflow_id, agents(name, color)")
      .eq("workspace_id", ws.id)
      .order("position"),
    supabase.from("v_automation_stats_month").select("*").eq("workspace_id", ws.id).maybeSingle(),
    supabase
      .from("workflow_runs")
      .select("automation_id")
      .eq("workspace_id", ws.id)
      .eq("is_dry_run", false)
      .gte("started_at", monthStart)
      .not("automation_id", "is", null),
  ]);
  const runCount = new Map<string, number>();
  for (const r of runs ?? []) if (r.automation_id) runCount.set(r.automation_id, (runCount.get(r.automation_id) ?? 0) + 1);

  const items: GridAutomation[] = (automations ?? []).map((a) => {
    const agent = (Array.isArray(a.agents) ? a.agents[0] : a.agents) as { name: string; color: string | null } | null;
    return {
      id: a.id,
      key: a.key,
      name: a.name,
      description: a.description,
      category: a.category,
      icon: a.icon,
      color: agentColor(a.color ?? agent?.color),
      enabled: a.enabled,
      agentName: agent?.name ?? null,
      agentColor: agentColor(agent?.color),
      runs: runCount.get(a.id) ?? 0,
    };
  });
  const on = items.filter((a) => a.enabled).length;
  const hours = Number(stats?.hours_saved ?? 0);

  return (
    <AutomationsGrid
      items={items}
      canManage={canManage(role)}
      header={{ on, total: items.length }}
      stats={{
        runs: stats?.runs ?? 0,
        live: on,
        hours: Math.round(hours * 10) / 10,
        weeks: Math.round((hours / 40) * 10) / 10,
        pipeline: formatMoneyCompact(stats?.pipeline_touched_cents ?? 0, ws),
        successRate: stats?.success_rate_pct ?? null,
        neededHuman: stats?.needed_human ?? 0,
      }}
    />
  );
}
