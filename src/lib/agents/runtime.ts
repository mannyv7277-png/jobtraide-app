import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import { anthropic, FALLBACK_BETA } from "@/lib/ai/client";
import { resolveModel } from "@/lib/ai/models";
import { costUsdMicros } from "@/lib/ai/usage";
import { executeGuardedAction } from "@/lib/supervisor";
import { db, loadAgentByKey, loadWorkspace, logActivity, type FullWorkspace } from "@/lib/supervisor/store";
import type { Channel, GuardedAction, GuardResult } from "@/lib/supervisor/types";
import { contextBlock, loadTurnData, type TurnData } from "./context";
import { mockAgentTurn } from "./mock-agent";
import { renderAgentPrompt } from "./prompts";
import { anthropicTools, runTool, type TurnContext } from "./tools";

export type AgentKey = "lead_responder" | "nurture" | "sequence" | "scheduler" | "payments" | "site_ops" | "supplier" | "reputation" | "supervisor" | "custom";

/** Spec 12.1. */
export interface AgentTurnInput {
  workspaceId: string;
  agentKey?: AgentKey;
  /** A specific agent row (custom agents share the "custom" key). */
  agentId?: string;
  threadId?: string;
  contactId?: string;
  trigger: { type: string; payload: Record<string, unknown> };
  runId?: string;
  dryRun?: boolean;
  /** Force the deterministic agent even when a key is configured. */
  mock?: boolean;
  now?: Date;
}

export interface ProposedOutcome {
  action: GuardedAction;
  result: GuardResult;
}

export interface AgentTurnResult {
  replyText?: string;
  actions: GuardedAction[];
  handoff?: { reason: string };
  summary: string;
  outcomes: ProposedOutcome[];
  skipped?: string;
  runId?: string;
  engine: "anthropic" | "mock" | "none";
}

const MAX_ITERATIONS = 8;
const MONEY_RE = /([$£€]\s?\d)|(\d+(\.\d+)?\s?%)|\b(discount|refund|late fee|payment plan|price match|deal)\b/i;

/** Agent replies that quote amounts or deals are flagged so price-talk rules apply (spec 13.1 step 4). */
export function looksMoneyRelated(text: string): boolean {
  return MONEY_RE.test(text);
}

type Msg = Anthropic.Beta.Messages.BetaMessageParam;

/** Thread history → alternating user/assistant turns that start and end with the customer. */
export function historyToMessages(history: TurnData["history"], trigger: { type: string }, companyName: string): Msg[] {
  const turns: { role: "user" | "assistant"; text: string }[] = [];
  for (const m of history) {
    if (m.channel === "internal" || !m.body) continue;
    if (m.direction === "outbound" && !["sent", "delivered", "read"].includes(m.status)) continue;
    const role = m.direction === "inbound" ? "user" : "assistant";
    const prev = turns.at(-1);
    if (prev && prev.role === role) prev.text += `\n\n${m.body}`;
    else turns.push({ role, text: m.body });
  }
  if (turns[0]?.role === "assistant") turns.unshift({ role: "user", text: `(Conversation started by ${companyName}.)` });
  if (!turns.length || turns.at(-1)!.role === "assistant") {
    turns.push({
      role: "user",
      text: `(No new message from the customer. Trigger: ${trigger.type}. Decide whether anything should be sent; answer NO_REPLY if not.)`,
    });
  }
  return turns.map((t) => ({ role: t.role, content: t.text }));
}

async function logUsage(workspaceId: string, agentId: string, runId: string | null, model: string, usage: Anthropic.Beta.Messages.BetaUsage) {
  await db()
    .from("ai_usage")
    .insert({
      workspace_id: workspaceId,
      agent_id: agentId,
      run_id: runId,
      model,
      input_tokens: usage.input_tokens + (usage.cache_read_input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0),
      output_tokens: usage.output_tokens,
      cost_usd_micros: costUsdMicros(model, usage),
    });
}

/** Manual tool loop (reads run now; writes/sends are collected as proposed actions). */
async function anthropicTurn(
  client: Anthropic,
  ws: FullWorkspace,
  agent: { id: string; key: string; name: string; tone: string; instructions: string | null; description: string | null; model_tier: string },
  data: TurnData,
  ctx: TurnContext,
  trigger: { type: string },
  runId: string | null,
): Promise<{ reply: string | null; actions: GuardedAction[]; refused: boolean }> {
  const model = resolveModel(agent.model_tier, typeof ws.settings.default_model_tier === "string" ? ws.settings.default_model_tier : null);
  const system = `${renderAgentPrompt(ws, agent, ctx.channel)}\n\n${contextBlock(ws, data, trigger, ctx.now)}`;
  const tools = anthropicTools(agent.key);
  const messages: Msg[] = historyToMessages(data.history, trigger, ws.name);
  const actions: GuardedAction[] = [];

  for (let i = 0; i < MAX_ITERATIONS; i++) {
    const response = await client.beta.messages.create({
      model,
      max_tokens: 16000,
      system,
      messages,
      tools: tools as Anthropic.Beta.Messages.BetaToolUnion[],
      thinking: { type: "adaptive" },
      output_config: { effort: "medium" },
      betas: [FALLBACK_BETA],
      fallbacks: "default",
    });
    await logUsage(ws.id, agent.id, runId, response.model, response.usage);

    if (response.stop_reason === "refusal") return { reply: null, actions, refused: true };

    if (response.stop_reason === "tool_use") {
      messages.push({ role: "assistant", content: response.content });
      const results: Anthropic.Beta.Messages.BetaToolResultBlockParam[] = [];
      for (const block of response.content) {
        if (block.type !== "tool_use") continue;
        const out = await runTool(block.name, block.input, ctx);
        if (out.kind === "read") results.push({ type: "tool_result", tool_use_id: block.id, content: JSON.stringify(out.result ?? null) });
        else if (out.kind === "action") {
          actions.push(out.action);
          results.push({
            type: "tool_result",
            tool_use_id: block.id,
            content: "Proposed. The Supervisor reviews it after your reply; don't tell the customer it's done yet.",
          });
        } else results.push({ type: "tool_result", tool_use_id: block.id, content: out.error, is_error: true });
      }
      messages.push({ role: "user", content: results });
      continue;
    }

    if (response.stop_reason === "pause_turn") {
      messages.push({ role: "assistant", content: response.content });
      continue;
    }

    const text = response.content
      .filter((b): b is Anthropic.Beta.Messages.BetaTextBlock => b.type === "text")
      .map((b) => b.text)
      .join("\n")
      .trim();
    return { reply: text && text !== "NO_REPLY" ? text : null, actions, refused: false };
  }
  return { reply: null, actions, refused: false };
}

/** Order: internal writes, then the reply, then hand-offs (a hand-off turns the AI off on the thread). */
function orderActions(actions: GuardedAction[], reply: GuardedAction | null): GuardedAction[] {
  const handoffs = actions.filter((a) => a.type === "handoff_to_human" || a.type === "handoff_to_agent");
  const rest = actions.filter((a) => a.type !== "handoff_to_human" && a.type !== "handoff_to_agent");
  return [...rest, ...(reply ? [reply] : []), ...handoffs];
}

export async function runAgentTurn(input: AgentTurnInput): Promise<AgentTurnResult> {
  const now = input.now ?? new Date();
  const ws = await loadWorkspace(input.workspaceId);
  if (!ws) return { actions: [], outcomes: [], summary: "Workspace not found", skipped: "no_workspace", engine: "none" };

  const agentRow = input.agentId
    ? (await db().from("agents").select("*").eq("workspace_id", ws.id).eq("id", input.agentId).maybeSingle()).data
    : await loadAgentByKey(ws.id, input.agentKey ?? "lead_responder");
  if (!agentRow) return { actions: [], outcomes: [], summary: "Agent not found", skipped: "no_agent", engine: "none" };
  if (!agentRow.enabled || agentRow.paused_at)
    return { actions: [], outcomes: [], summary: `${agentRow.name} is paused`, skipped: "agent_paused", engine: "none" };

  const data = await loadTurnData(ws, { threadId: input.threadId, contactId: input.contactId });
  if (data.thread && !data.thread.ai_enabled)
    return { actions: [], outcomes: [], summary: "A person took over this thread", skipped: "human_takeover", engine: "none" };
  if (ws.supervisor_mode === "paused") {
    // Inbound is stored; nothing is drafted while Pause all is on.
    return { actions: [], outcomes: [], summary: "Pause all is on", skipped: "paused", engine: "none" };
  }

  const channel = (data.thread?.channel ?? "sms") as Channel;
  const ctx: TurnContext = {
    ws,
    agentId: agentRow.id,
    agentKey: agentRow.key,
    now,
    threadId: data.thread?.id ?? null,
    channel,
    contactId: data.contact?.id ?? null,
    enquiryId: data.enquiry?.id ?? null,
  };

  // Each turn is a run: the circuit breaker reads failed / total runs per agent.
  let runId = input.runId ?? null;
  // A workflow run passes its own id: the workflow owns that run's status.
  const ownsRun = !input.runId;
  if (!runId && !input.dryRun) {
    const { data: run } = await db()
      .from("workflow_runs")
      .insert({
        workspace_id: ws.id,
        agent_id: agentRow.id,
        status: "running",
        trigger_event: input.trigger.type,
        trigger_payload: input.trigger.payload as never,
      })
      .select("id")
      .single();
    runId = run?.id ?? null;
  }

  const client = input.mock ? null : anthropic();
  const engine: AgentTurnResult["engine"] = client ? "anthropic" : "mock";
  try {
    let reply: string | null;
    let actions: GuardedAction[];
    let summary: string;
    if (client) {
      const r = await anthropicTurn(client, ws, agentRow, data, ctx, input.trigger, runId);
      reply = r.reply;
      actions = r.actions;
      if (r.refused)
        actions.push({
          type: "handoff_to_human",
          reason: "The AI declined to answer this one",
          urgency: "normal",
          threadId: ctx.threadId ?? undefined,
          contactId: ctx.contactId ?? undefined,
        });
      summary = reply ? `Replied to ${data.contact?.full_name ?? "a customer"}` : r.refused ? "Handed off (AI declined)" : "No reply needed";
    } else {
      const r = await mockAgentTurn(ws, agentRow, data, input.trigger, now);
      reply = r.reply;
      actions = r.actions;
      summary = r.summary;
    }

    const replyAction: GuardedAction | null =
      reply && ctx.contactId
        ? {
            type: "send_message",
            channel,
            contactId: ctx.contactId,
            threadId: ctx.threadId ?? undefined,
            body: reply,
            transactional: input.trigger.type === "message/inbound",
            metadata: looksMoneyRelated(reply) ? { money_related: true } : undefined,
          }
        : null;

    const ordered = orderActions(actions, replyAction);
    const outcomes: ProposedOutcome[] = [];
    for (const action of ordered) {
      const result = await executeGuardedAction(action, {
        workspaceId: ws.id,
        agentId: agentRow.id,
        runId: runId ?? undefined,
        dryRun: input.dryRun,
        source: "agent",
        now,
      });
      outcomes.push({ action, result });
    }

    if (!input.dryRun) {
      if (runId && ownsRun)
        await db()
          .from("workflow_runs")
          .update({ status: "succeeded", finished_at: new Date().toISOString(), needed_human: outcomes.some((o) => o.result.outcome === "needs_approval") })
          .eq("id", runId);
      const needsYou = outcomes.some((o) => o.result.outcome === "needs_approval");
      await db()
        .from("agents")
        .update({ status: needsYou ? "needs_you" : "working", current_task: summary.slice(0, 200) })
        .eq("id", agentRow.id);
      await logActivity({
        workspaceId: ws.id,
        actorType: "agent",
        agentId: agentRow.id,
        action: "agent.turn",
        summary: `${agentRow.name}: ${summary}`,
        entityType: "thread",
        entityId: ctx.threadId,
        metadata: { engine, run_id: runId },
      });
    }

    const handoff = actions.find((a) => a.type === "handoff_to_human");
    return {
      replyText: reply ?? undefined,
      actions: ordered,
      handoff: handoff && handoff.type === "handoff_to_human" ? { reason: handoff.reason } : undefined,
      summary,
      outcomes,
      runId: runId ?? undefined,
      engine,
    };
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    if (runId && ownsRun) await db().from("workflow_runs").update({ status: "failed", error, finished_at: new Date().toISOString() }).eq("id", runId);
    await db()
      .from("agents")
      .update({ status: "error", current_task: `Error: ${error}`.slice(0, 200) })
      .eq("id", agentRow.id);
    throw e;
  }
}
