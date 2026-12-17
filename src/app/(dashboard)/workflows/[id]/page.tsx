import "@xyflow/react/dist/style.css";
import { notFound } from "next/navigation";
import { agentColor } from "@/config/agents";
import { WorkflowBuilder } from "@/components/workflows/builder";
import { createClient } from "@/lib/supabase/server";
import { formatMoneyCompact } from "@/lib/tenant/format";
import { canManage, requireWorkspace } from "@/lib/tenant/server";
import { DEFAULT_BUDGET_THRESHOLD_CENTS } from "@/lib/workflows/constants";
import type { WorkflowGraph } from "@/lib/workflows/schema";

/** Screen 6: the visual workflow builder. */
export default async function WorkflowPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { workspace: ws, role } = await requireWorkspace();
  const supabase = await createClient();
  const [{ data: wf }, { data: agents }, { data: stages }, { data: settingsRow }, { data: automation }] = await Promise.all([
    supabase
      .from("workflows")
      .select("id, name, description, status, version, graph_json, published_graph_json, created_by_ai, owner_agent_id, updated_at")
      .eq("workspace_id", ws.id)
      .eq("id", id)
      .maybeSingle(),
    supabase.from("agents").select("id, key, name, color").eq("workspace_id", ws.id).order("position"),
    supabase.from("pipeline_stages").select("key, label").eq("workspace_id", ws.id).order("position"),
    supabase.from("workspaces").select("settings").eq("id", ws.id).single(),
    supabase.from("automations").select("id, name, enabled").eq("workspace_id", ws.id).eq("workflow_id", id).maybeSingle(),
  ]);
  if (!wf) notFound();
  const settings = (settingsRow?.settings ?? {}) as { budget_threshold_cents?: number };
  const threshold = typeof settings.budget_threshold_cents === "number" ? settings.budget_threshold_cents : DEFAULT_BUDGET_THRESHOLD_CENTS;
  const owner = (agents ?? []).find((a) => a.id === wf.owner_agent_id);
  return (
    <WorkflowBuilder
      workflow={{
        id: wf.id,
        name: wf.name,
        description: wf.description,
        status: wf.status,
        version: wf.version,
        graph: wf.graph_json as unknown as WorkflowGraph,
        hasUnpublished: JSON.stringify(wf.graph_json) !== JSON.stringify(wf.published_graph_json),
        createdByAi: wf.created_by_ai,
        ownerAgentKey: owner?.key ?? null,
      }}
      automation={automation ? { id: automation.id, name: automation.name, enabled: automation.enabled } : null}
      agents={(agents ?? []).filter((a) => a.key !== "supervisor").map((a) => ({ key: a.key, name: a.name, color: agentColor(a.color) }))}
      stages={(stages ?? []).map((s) => ({ key: s.key, label: s.label }))}
      labelVars={{ budget_threshold: formatMoneyCompact(threshold, ws), terminology: { ...ws.terminology } as Record<string, string> }}
      canEdit={canManage(role)}
    />
  );
}
