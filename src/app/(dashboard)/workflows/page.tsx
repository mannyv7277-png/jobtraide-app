import Link from "next/link";
import { NewWorkflowButton } from "@/components/workflows/new-workflow-button";
import { BuildWithAiDialog } from "@/components/automations/build-with-ai-dialog";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { createClient } from "@/lib/supabase/server";
import { relativeTime } from "@/lib/tenant/format";
import { canManage, requireWorkspace } from "@/lib/tenant/server";
import { TRIGGER_TYPES } from "@/lib/workflows/schema";

/** Workflows list (spec 9.6): status, trigger, run count, last run, Open. */
export default async function WorkflowsPage() {
  const { workspace: ws, role } = await requireWorkspace();
  const supabase = await createClient();
  const [{ data: workflows }, { data: runs }] = await Promise.all([
    supabase
      .from("workflows")
      .select("id, name, description, status, trigger_type, version, created_by_ai, updated_at, agents(name), automations(enabled)")
      .eq("workspace_id", ws.id)
      .neq("status", "archived")
      .order("updated_at", { ascending: false }),
    supabase
      .from("workflow_runs")
      .select("workflow_id, started_at")
      .eq("workspace_id", ws.id)
      .eq("is_dry_run", false)
      .order("started_at", { ascending: false })
      .limit(5000),
  ]);
  const stats = new Map<string, { n: number; last: string }>();
  for (const r of runs ?? []) {
    if (!r.workflow_id) continue;
    const s = stats.get(r.workflow_id);
    if (s) s.n++;
    else stats.set(r.workflow_id, { n: 1, last: r.started_at });
  }
  const manage = canManage(role);
  return (
    <div className="space-y-5">
      <PageHeader
        title="Workflows"
        description="Every automation is a workflow. Drafts never run until you publish them."
        actions={
          <>
            <NewWorkflowButton disabled={!manage} />
            <BuildWithAiDialog disabled={!manage} />
          </>
        }
      />
      <div className="grid gap-3 lg:grid-cols-2">
        {(workflows ?? []).map((w) => {
          const s = stats.get(w.id);
          const agent = (Array.isArray(w.agents) ? w.agents[0] : w.agents) as { name: string } | null;
          const automation = (Array.isArray(w.automations) ? w.automations[0] : w.automations) as { enabled: boolean } | null;
          const off = automation && !automation.enabled;
          return (
            <Link key={w.id} href={`/workflows/${w.id}`} className="card flex flex-col gap-2 p-4 transition-shadow hover:shadow-md" data-testid="workflow-card">
              <div className="flex items-start justify-between gap-2">
                <h3 className="font-semibold text-ink">{w.name}</h3>
                <div className="flex shrink-0 gap-1">
                  {w.created_by_ai && <Badge variant="ai">AI</Badge>}
                  <Badge variant={off ? "warning" : w.status === "active" ? "success" : w.status === "paused" ? "warning" : "default"}>
                    {off ? "Off" : w.status === "active" ? "Active" : w.status === "paused" ? "Paused" : "Draft"}
                  </Badge>
                </div>
              </div>
              {w.description && <p className="line-clamp-2 text-sm text-ink-muted">{w.description}</p>}
              <p className="mt-auto flex flex-wrap gap-x-3 border-t border-slate-100 pt-2 text-xs text-ink-muted">
                <span>{TRIGGER_TYPES[w.trigger_type as keyof typeof TRIGGER_TYPES] ?? w.trigger_type}</span>
                {agent && <span>{agent.name}</span>}
                <span>{s?.n ?? 0} runs</span>
                <span>{s ? `last ${relativeTime(s.last)}` : "never run"}</span>
                <span>v{w.version}</span>
              </p>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
