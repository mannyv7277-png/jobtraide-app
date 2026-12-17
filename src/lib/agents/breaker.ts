import "server-only";
import { parseRules } from "@/lib/supervisor/rules";
import { circuitBreakerDecision } from "@/lib/supervisor/checks";
import { db, logDecision, notify } from "@/lib/supervisor/store";

/**
 * Every 15 minutes (spec 17): apply the circuit breaker to agents that aren't sending right now, so a
 * failing agent is warned / paused even between actions.
 */
export async function sweepCircuitBreakers(now = new Date()): Promise<{ warned: number; paused: number }> {
  const { data: agents } = await db()
    .from("agents")
    .select("id, workspace_id, key, name, enabled, paused_at, max_unanswered_messages, working_hours, breaker_warned_at")
    .is("paused_at", null)
    .eq("enabled", true);
  let warned = 0;
  let paused = 0;
  const rulesByWs = new Map<string, ReturnType<typeof parseRules>>();
  for (const a of agents ?? []) {
    if (!rulesByWs.has(a.workspace_id)) {
      const { data } = await db().from("supervisor_rules").select("key, enabled, config").eq("workspace_id", a.workspace_id);
      rulesByWs.set(a.workspace_id, parseRules(data ?? []));
    }
    const rules = rulesByWs.get(a.workspace_id)!;
    if (!rules.circuit_breaker.enabled) continue;
    const since = new Date(now.getTime() - rules.circuit_breaker.window_hours * 3600_000).toISOString();
    const base = () => db().from("workflow_runs").select("id", { count: "exact", head: true }).eq("agent_id", a.id).gte("started_at", since);
    const [{ count: total }, { count: failed }] = await Promise.all([base().neq("status", "running"), base().eq("status", "failed")]);
    const d = circuitBreakerDecision({ total: total ?? 0, failed: failed ?? 0 }, rules, { ...a, working_hours: null }, now);
    if (d.state === "warn") {
      warned++;
      await db().from("agents").update({ breaker_warned_at: now.toISOString() }).eq("id", a.id);
      await notify(a.workspace_id, `${a.name} is making errors`, `${d.ratePct}% of its runs failed. It will pause if this continues.`, "/supervisor");
      await logDecision({
        workspaceId: a.workspace_id,
        agentId: a.id,
        kind: "flagged",
        title: `${a.name} errors passed the limit`,
        detail: `${d.ratePct}% of runs failed · first warning`,
      });
    } else if (d.state === "pause") {
      paused++;
      await db().from("agents").update({ paused_at: now.toISOString(), paused_reason: "circuit_breaker", status: "paused" }).eq("id", a.id);
      await notify(a.workspace_id, `${a.name} was paused`, `Errors stayed above the limit (${d.ratePct}%).`, "/supervisor");
      await logDecision({
        workspaceId: a.workspace_id,
        agentId: a.id,
        kind: "paused_agent",
        title: `Paused ${a.name}`,
        detail: `Errors at ${d.ratePct}% after a warning`,
      });
    }
  }
  return { warned, paused };
}
