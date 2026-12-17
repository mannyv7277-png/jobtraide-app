import "server-only";
import { z } from "zod";
import { smartJson } from "@/lib/ai/structured";
import { anthropic } from "@/lib/ai/client";
import { buildDraftFromPrompt } from "./build-mock";
import { CONDITION_OPS, CRM_ACTIONS, NODE_TYPES, TRIGGER_TYPES, type WorkflowGraph } from "./schema";
import { validateGraph, type ValidationIssue } from "./validate";

const Draft = z.object({
  name: z.string().min(1).max(80),
  description: z.string().max(300).default(""),
  owner_agent_key: z.string().nullable().default(null),
  graph: z.unknown(),
});

function systemPrompt(agentKeys: string[]) {
  return `You design automation workflows for a contractor CRM. Reply with JSON only:
{"name": string, "description": string, "owner_agent_key": string|null, "graph": {"nodes": [...], "edges": [...]}}

Node: {"id", "type", "position": {"x","y"}, "data": {"label", "subtitle"?, "config": {...}}}. Lay nodes out left to right, 280px apart, y=200 for the main path.
Node types: ${NODE_TYPES.join(", ")}.
- trigger (exactly one, first): config.trigger_type one of ${Object.keys(TRIGGER_TYPES).join(", ")}; optional config.sources ["meta","google","website"] or config.channels ["sms","whatsapp","email"].
- channel_action: config {channel: "preferred"|"sms"|"whatsapp"|"email", template: message text with {{contact.first_name}}, {{workspace.name}}, {{terminology.site_visit}}, {{quote.number}}, {{invoice.balance}} placeholders, agent_key?}.
- crm_action: config {action: one of ${CRM_ACTIONS.join(", ")}, params: {...}} (create_task {title, priority}; notify {title, body}; set_stage {stage_key}; add_tag {tag}).
- condition: config {logic: "and"|"or", clauses: [{field: context path such as "enquiry.budget_cents" (money in cents; the threshold is "{{workspace.budget_threshold_cents}}"), "enquiry.in_service_area", "enquiry.qualified", "thread.replied_since_start", "invoice.status", "review.rating", op: one of ${CONDITION_OPS.join(", ")}, value}]}; needs edges with sourceHandle "true" and "false".
- wait: config {duration: "30m"|"24h"|"2d"|"1w"}.
- approval: config {title, summary}; edges with sourceHandle "approved" (required) and "declined".
- ai_agent: config {agent_key, goal, mode: "qualify"|"reply"}.
- calendar_action: config {action: "offer_slots"|"reschedule", require_approval?, notify_client?}.
- handoff: config {agent_key} or {target: "human", reason}. Terminal.
- end: terminal.
Agent keys available: ${agentKeys.join(", ")}.
Edges: {"id","source","target","sourceHandle"?}. Every node must be reachable from the trigger, no cycles. Anything that changes money must go through an approval node. Keep it to the fewest nodes that do the job. Never use a company name, currency or trade in text: use placeholders.`;
}

export interface BuildResult {
  name: string;
  description: string;
  ownerAgentKey: string | null;
  graph: WorkflowGraph;
  issues: ValidationIssue[];
  source: "ai" | "template";
}

/**
 * Build with AI (spec 9.3 / 14): the smart model drafts a graph, which is checked with the same
 * validator as Publish; one repair round on failure. Without credentials (mock mode) a keyword
 * planner builds the draft. The result is always saved as a draft for review, never activated.
 */
export async function buildWorkflowWithAi(workspaceId: string, prompt: string, agentKeys: string[]): Promise<BuildResult> {
  if (anthropic()) {
    let feedback = "";
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const draft = await smartJson(Draft, {
          workspaceId,
          system: systemPrompt(agentKeys),
          prompt: `Build this automation: ${prompt}${feedback}`,
        });
        if (!draft) break; // refused
        const v = validateGraph(draft.graph, { agentKeys });
        if (v.ok && v.graph) {
          return {
            name: draft.name,
            description: draft.description,
            ownerAgentKey: draft.owner_agent_key && agentKeys.includes(draft.owner_agent_key) ? draft.owner_agent_key : null,
            graph: v.graph,
            issues: v.issues,
            source: "ai",
          };
        }
        feedback = `\n\nYour last draft had these problems; return a corrected one:\n- ${v.issues.map((i) => i.message).join("\n- ")}`;
      } catch (e) {
        feedback = `\n\nYour last reply wasn't valid JSON for the schema (${e instanceof Error ? e.message.slice(0, 300) : "parse error"}). Return only the JSON object.`;
      }
    }
  }
  const draft = buildDraftFromPrompt(prompt, agentKeys);
  const v = validateGraph(draft.graph, { agentKeys });
  return { ...draft, graph: v.graph ?? draft.graph, issues: v.issues, source: "template" };
}
