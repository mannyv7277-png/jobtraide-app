import "server-only";
import { db } from "@/lib/supervisor/store";
import { runAgentTurn, type AgentTurnResult } from "./runtime";

/**
 * Inbound reply routing (spec 17 message.inboundReply): the thread's assigned agent answers unless a
 * person took over. Threads without an agent go to the Lead Responder.
 */
export async function respondToThread(input: {
  workspaceId: string;
  threadId: string;
  trigger: { type: string; payload: Record<string, unknown> };
}): Promise<AgentTurnResult | null> {
  const { data: thread } = await db()
    .from("threads")
    .select("id, ai_enabled, assigned_agent_id, channel")
    .eq("workspace_id", input.workspaceId)
    .eq("id", input.threadId)
    .maybeSingle();
  if (!thread || !thread.ai_enabled) return null;
  if (thread.channel === "internal") return null;
  return runAgentTurn({
    workspaceId: input.workspaceId,
    agentId: thread.assigned_agent_id ?? undefined,
    agentKey: thread.assigned_agent_id ? undefined : "lead_responder",
    threadId: thread.id,
    trigger: input.trigger,
  });
}
