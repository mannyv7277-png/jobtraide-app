import { NODE_TYPES, outHandles, SUB_NODE_TYPES, WorkflowGraph, type NodeType } from "./schema";
import { parseDuration } from "./render";

export interface ValidationIssue {
  nodeId?: string;
  message: string;
}

/**
 * Spec 14.3: exactly one trigger; every node reachable; no cycles; conditions have true and false
 * edges; channel actions have templates; referenced agents exist.
 */
export function validateGraph(raw: unknown, opts: { agentKeys?: string[] } = {}): { ok: boolean; issues: ValidationIssue[]; graph?: WorkflowGraph } {
  const parsed = WorkflowGraph.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, issues: parsed.error.issues.slice(0, 5).map((i) => ({ message: `${i.path.join(".")}: ${i.message}` })) };
  }
  const graph = parsed.data;
  const issues: ValidationIssue[] = [];
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  if (byId.size !== graph.nodes.length) issues.push({ message: "Two steps share the same id" });

  const triggers = graph.nodes.filter((n) => n.type === "trigger");
  if (triggers.length !== 1) issues.push({ message: triggers.length ? "Only one trigger is allowed" : "Add a trigger to start the workflow" });

  for (const e of graph.edges) {
    if (!byId.has(e.source) || !byId.has(e.target)) issues.push({ message: `Connection ${e.id} points to a missing step` });
  }

  // Main flow = edges whose source is not a sub-node.
  const flow = graph.edges.filter((e) => byId.has(e.source) && byId.has(e.target) && !SUB_NODE_TYPES.has(byId.get(e.source)!.type));
  const outs = new Map<string, typeof flow>();
  for (const e of flow) outs.set(e.source, [...(outs.get(e.source) ?? []), e]);

  // Reachability + cycles from the trigger.
  if (triggers.length === 1) {
    const seen = new Set<string>();
    const stack = new Set<string>();
    let cycle = false;
    const visit = (id: string) => {
      if (stack.has(id)) {
        cycle = true;
        return;
      }
      if (seen.has(id)) return;
      seen.add(id);
      stack.add(id);
      for (const e of outs.get(id) ?? []) visit(e.target);
      stack.delete(id);
    };
    visit(triggers[0]!.id);
    if (cycle) issues.push({ message: "The workflow loops back on itself. Remove the loop." });
    for (const n of graph.nodes) {
      if (SUB_NODE_TYPES.has(n.type)) {
        const attached = graph.edges.some((e) => e.source === n.id && byId.get(e.target)?.type === "ai_agent");
        if (!attached) issues.push({ nodeId: n.id, message: `"${n.data.label}" must connect to an AI Agent` });
      } else if (!seen.has(n.id)) issues.push({ nodeId: n.id, message: `"${n.data.label}" can't be reached from the trigger` });
    }
  }

  const agentKeys = opts.agentKeys ? new Set(opts.agentKeys) : null;
  for (const n of graph.nodes) {
    if (!NODE_TYPES.includes(n.type as NodeType)) continue;
    const cfg = n.data.config ?? {};
    const handles = new Set((outs.get(n.id) ?? []).map((e) => e.sourceHandle || "out"));
    if (n.type === "condition") {
      if (!handles.has("true") || !handles.has("false")) issues.push({ nodeId: n.id, message: `"${n.data.label}" needs both a true and a false path` });
      if (!Array.isArray(cfg.clauses) || !cfg.clauses.length) issues.push({ nodeId: n.id, message: `"${n.data.label}" has no rules` });
    }
    if (n.type === "approval" && !handles.has("approved")) issues.push({ nodeId: n.id, message: `"${n.data.label}" needs an approved path` });
    if (n.type === "channel_action" && !(typeof cfg.template === "string" && cfg.template.trim()))
      issues.push({ nodeId: n.id, message: `"${n.data.label}" needs a message template` });
    if (n.type === "wait" && parseDuration(cfg.duration) == null && cfg.until !== "event")
      issues.push({ nodeId: n.id, message: `"${n.data.label}" needs a duration like 2d or 5m` });
    if (agentKeys && typeof cfg.agent_key === "string" && !agentKeys.has(cfg.agent_key))
      issues.push({ nodeId: n.id, message: `"${n.data.label}" uses an agent this workspace doesn't have` });
    for (const h of handles) {
      if (!outHandles(n.type).includes(h)) issues.push({ nodeId: n.id, message: `"${n.data.label}" has a connection from an unknown port (${h})` });
    }
  }
  return { ok: issues.length === 0, issues, graph };
}
