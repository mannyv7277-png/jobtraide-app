import "server-only";
import { db } from "@/lib/supervisor/store";
import type { Database, Json } from "@/types/database";

type AgentKey = Database["public"]["Enums"]["agent_key"];
type WorkflowUpdate = Database["public"]["Tables"]["workflows"]["Update"];
import { TRIGGER_TYPE_KEYS, type TriggerType, type WorkflowGraph } from "./schema";
import { WORKFLOW_TEMPLATES } from "./templates";
import { validateGraph } from "./validate";

export async function agentKeys(workspaceId: string): Promise<string[]> {
  const { data } = await db().from("agents").select("key").eq("workspace_id", workspaceId);
  return (data ?? []).map((a) => a.key);
}

/** The trigger node's type and filters are mirrored onto the workflow row so dispatch can query them. */
export function triggerFromGraph(graph: WorkflowGraph): { trigger_type: TriggerType; trigger_config: Record<string, unknown> } {
  const t = graph.nodes.find((n) => n.type === "trigger");
  const cfg = (t?.data.config ?? {}) as Record<string, unknown>;
  const type = TRIGGER_TYPE_KEYS.includes(cfg.trigger_type as TriggerType) ? (cfg.trigger_type as TriggerType) : "manual";
  const rest = { ...cfg };
  delete rest.trigger_type;
  return { trigger_type: type, trigger_config: rest };
}

/**
 * Workspaces provisioned before Phase 3 have automations without workflows: create the automation's
 * template workflow on first open. It mirrors the automation's switch (active, gated by enabled).
 */
export async function ensureAutomationWorkflow(workspaceId: string, automationId: string, userId?: string | null): Promise<string | null> {
  const { data: a } = await db()
    .from("automations")
    .select("id, key, name, workflow_id, agent_id")
    .eq("workspace_id", workspaceId)
    .eq("id", automationId)
    .maybeSingle();
  if (!a) return null;
  if (a.workflow_id) return a.workflow_id;
  const tpl = WORKFLOW_TEMPLATES[a.key];
  if (!tpl) return null;
  const graph = tpl.graph as unknown as NonNullable<Json>;
  const { data: wf, error } = await db()
    .from("workflows")
    .insert({
      workspace_id: workspaceId,
      name: a.name,
      description: tpl.description,
      trigger_type: tpl.trigger_type,
      trigger_config: (tpl.trigger_config ?? {}) as NonNullable<Json>,
      graph_json: graph,
      published_graph_json: graph,
      status: "active",
      owner_agent_id: a.agent_id,
      created_by_user_id: userId ?? null,
    })
    .select("id")
    .single();
  if (error) throw new Error(`Could not create workflow: ${error.message}`);
  await db().from("automations").update({ workflow_id: wf.id }).eq("id", a.id);
  return wf.id;
}

export interface SaveInput {
  name?: string;
  description?: string | null;
  graph?: unknown;
  ownerAgentKey?: string | null;
}

/** Save the draft graph (bumps the version). Publishing is separate and validates first. */
export async function saveWorkflow(workspaceId: string, workflowId: string, input: SaveInput) {
  const { data: wf } = await db().from("workflows").select("id, version").eq("workspace_id", workspaceId).eq("id", workflowId).maybeSingle();
  if (!wf) return { ok: false as const, error: "Workflow not found", status: 404 };
  const patch: WorkflowUpdate = { updated_at: new Date().toISOString() };
  if (input.name !== undefined) patch.name = input.name;
  if (input.description !== undefined) patch.description = input.description;
  if (input.ownerAgentKey !== undefined) {
    const { data: ag } = input.ownerAgentKey
      ? await db()
          .from("agents")
          .select("id")
          .eq("workspace_id", workspaceId)
          .eq("key", input.ownerAgentKey as AgentKey)
          .maybeSingle()
      : { data: null };
    patch.owner_agent_id = ag?.id ?? null;
  }
  let issues: ReturnType<typeof validateGraph>["issues"] = [];
  if (input.graph !== undefined) {
    const v = validateGraph(input.graph, { agentKeys: await agentKeys(workspaceId) });
    if (!v.graph) return { ok: false as const, error: v.issues[0]?.message ?? "Invalid graph", status: 422, issues: v.issues };
    issues = v.issues;
    patch.graph_json = v.graph as unknown as NonNullable<Json>;
    patch.version = wf.version + 1;
  }
  const { error } = await db().from("workflows").update(patch).eq("id", workflowId);
  if (error) return { ok: false as const, error: "Couldn't save", status: 500 };
  return { ok: true as const, version: (patch.version as number | undefined) ?? wf.version, issues };
}

/** Publish: the saved draft must validate; it becomes the graph live runs use, and the workflow goes active. */
export async function publishWorkflow(workspaceId: string, workflowId: string) {
  const { data: wf } = await db().from("workflows").select("id, graph_json").eq("workspace_id", workspaceId).eq("id", workflowId).maybeSingle();
  if (!wf) return { ok: false as const, error: "Workflow not found", status: 404 };
  const v = validateGraph(wf.graph_json, { agentKeys: await agentKeys(workspaceId) });
  if (!v.ok || !v.graph) return { ok: false as const, error: `Fix these first: ${v.issues.map((i) => i.message).join("; ")}`, status: 422, issues: v.issues };
  const trig = triggerFromGraph(v.graph);
  const { error } = await db()
    .from("workflows")
    .update({
      published_graph_json: v.graph as unknown as NonNullable<Json>,
      status: "active",
      trigger_type: trig.trigger_type,
      trigger_config: trig.trigger_config as NonNullable<Json>,
      updated_at: new Date().toISOString(),
    })
    .eq("id", workflowId);
  if (error) return { ok: false as const, error: "Couldn't publish", status: 500 };
  return { ok: true as const };
}

/** A new draft workflow (from scratch, a template, or Build with AI). Drafts never run until published. */
export async function createDraftWorkflow(
  workspaceId: string,
  input: { name: string; description?: string | null; graph: WorkflowGraph; createdByAi?: boolean; userId?: string | null; ownerAgentKey?: string | null },
) {
  const trig = triggerFromGraph(input.graph);
  let owner: string | null = null;
  if (input.ownerAgentKey) {
    const { data } = await db()
      .from("agents")
      .select("id")
      .eq("workspace_id", workspaceId)
      .eq("key", input.ownerAgentKey as AgentKey)
      .maybeSingle();
    owner = data?.id ?? null;
  }
  const { data, error } = await db()
    .from("workflows")
    .insert({
      workspace_id: workspaceId,
      name: input.name,
      description: input.description ?? null,
      trigger_type: trig.trigger_type,
      trigger_config: trig.trigger_config as NonNullable<Json>,
      graph_json: input.graph as unknown as NonNullable<Json>,
      status: "draft",
      created_by_ai: !!input.createdByAi,
      created_by_user_id: input.userId ?? null,
      owner_agent_id: owner,
    })
    .select("id")
    .single();
  if (error) throw new Error(`Could not create workflow: ${error.message}`);
  return data.id;
}

export const BLANK_GRAPH: WorkflowGraph = {
  nodes: [
    {
      id: "t1",
      type: "trigger",
      position: { x: 0, y: 200 },
      data: { label: "Lead received", subtitle: "Meta · Google · website", config: { trigger_type: "lead_received" } },
    },
    { id: "x1", type: "end", position: { x: 320, y: 200 }, data: { label: "End", config: {} } },
  ],
  edges: [{ id: "e-t1-x1", source: "t1", target: "x1" }],
  viewport: { x: 0, y: 0, zoom: 1 },
};
