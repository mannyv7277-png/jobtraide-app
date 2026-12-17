import { z } from "zod";
import { fail, MANAGERS, ok, readJson, requireApi } from "@/lib/api/session";
import { db, logActivity, logDecision } from "@/lib/supervisor/store";

const Body = z.object({ paused: z.boolean() });

/** Pause / resume one agent. Resuming also clears a circuit-breaker pause and its warning. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireApi(MANAGERS);
  if (!auth.ok) return auth.response;
  const parsed = Body.safeParse(await readJson(req));
  if (!parsed.success) return fail("paused must be true or false");
  const { id } = await params;
  const patch = parsed.data.paused
    ? { paused_at: new Date().toISOString(), paused_reason: "manual", status: "paused" as const }
    : { paused_at: null, paused_reason: null, status: "idle" as const, breaker_warned_at: null };
  const { data, error } = await db().from("agents").update(patch).eq("workspace_id", auth.workspaceId).eq("id", id).select("id, name").maybeSingle();
  if (error) return fail(error.message, 500);
  if (!data) return fail("Agent not found", 404);
  const verb = parsed.data.paused ? "Paused" : "Resumed";
  await logActivity({
    workspaceId: auth.workspaceId,
    actorType: "user",
    userId: auth.userId,
    action: parsed.data.paused ? "agent.paused" : "agent.resumed",
    summary: `${verb} ${data.name}`,
    entityType: "agent",
    entityId: id,
  });
  await logDecision({
    workspaceId: auth.workspaceId,
    agentId: id,
    kind: parsed.data.paused ? "paused_agent" : "resumed_agent",
    title: `${verb} ${data.name}`,
    detail: "By a person",
  });
  return ok({ paused: parsed.data.paused });
}
