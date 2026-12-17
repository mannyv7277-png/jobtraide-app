import { AGENT_DEFAULTS, agentColor } from "@/config/agents";
import { SupervisorBoard, type BoardAgent, type BoardData } from "@/components/supervisor/supervisor-board";
import { createClient } from "@/lib/supabase/server";
import { canManage, requireWorkspace } from "@/lib/tenant/server";
import { workspaceToday } from "@/lib/tenant/format";
import { fromZonedTime } from "date-fns-tz";

const LEFT = ["lead_responder", "nurture", "sequence", "scheduler"];
const RIGHT = ["payments", "site_ops", "supplier", "reputation"];

/** Screen 4: Supervisor command center. */
export default async function SupervisorPage() {
  const session = await requireWorkspace();
  const ws = session.workspace;
  const supabase = await createClient();
  const startOfDay = fromZonedTime(`${workspaceToday(ws.timezone)}T00:00:00`, ws.timezone).toISOString();

  const [
    { data: agents },
    { data: metrics },
    { data: approvals },
    { data: rules },
    { data: decisions },
    { data: runsToday },
    { data: queued },
    { data: automations },
  ] = await Promise.all([
    supabase
      .from("agents")
      .select(
        "id, key, name, description, instructions, tone, model_tier, channels, color, icon, status, current_task, progress_pct, handoff_condition, max_unanswered_messages, working_hours, enabled, paused_at, paused_reason, position",
      )
      .eq("workspace_id", ws.id)
      .neq("key", "supervisor")
      .order("position"),
    supabase.from("v_supervisor_metrics").select("*").eq("workspace_id", ws.id).maybeSingle(),
    supabase
      .from("approvals")
      .select("id, kind, title, summary, draft_body, created_at, requested_by_agent_id, execution_error")
      .eq("workspace_id", ws.id)
      .eq("status", "pending")
      .order("created_at", { ascending: false })
      .limit(50),
    supabase.from("supervisor_rules").select("id, key, label, description, enabled, config").eq("workspace_id", ws.id).order("position"),
    supabase
      .from("supervisor_decisions")
      .select("id, kind, title, detail, created_at, agent_id")
      .eq("workspace_id", ws.id)
      .order("created_at", { ascending: false })
      .limit(30),
    supabase
      .from("workflow_runs")
      .select("agent_id")
      .eq("workspace_id", ws.id)
      .eq("status", "succeeded")
      .gte("started_at", startOfDay)
      .not("agent_id", "is", null),
    supabase
      .from("messages")
      .select("sent_by_agent_id")
      .eq("workspace_id", ws.id)
      .in("status", ["queued", "pending_approval"])
      .not("sent_by_agent_id", "is", null),
    supabase.from("automations").select("id, name, icon, enabled, agent_id").eq("workspace_id", ws.id).order("position"),
  ]);

  const count = (rows: { [k: string]: string | null }[] | null, key: string) => {
    const m = new Map<string, number>();
    for (const r of rows ?? []) if (r[key]) m.set(r[key]!, (m.get(r[key]!) ?? 0) + 1);
    return m;
  };
  const doneToday = count(runsToday, "agent_id");
  const inQueue = count(queued, "sent_by_agent_id");
  const pendingByAgent = count(approvals, "requested_by_agent_id");

  const toBoard = (a: NonNullable<typeof agents>[number]): BoardAgent => ({
    id: a.id,
    key: a.key,
    name: a.name,
    description: a.description,
    instructions: a.instructions,
    tone: a.tone,
    modelTier: a.model_tier,
    channels: a.channels as BoardAgent["channels"],
    color: agentColor(a.color),
    icon: a.icon,
    status: a.paused_at ? "paused" : a.status,
    pausedReason: a.paused_reason,
    currentTask: a.current_task,
    progress: a.progress_pct ?? 0,
    handoffCondition: a.handoff_condition,
    handoffOptions: AGENT_DEFAULTS.find((d) => d.key === a.key)?.handoff_options ?? ["Anything about money", "Any complaint", "Asks for a person"],
    maxUnanswered: a.max_unanswered_messages,
    workingHours: a.working_hours as BoardAgent["workingHours"],
    enabled: a.enabled,
    doneToday: doneToday.get(a.id) ?? 0,
    inQueue: (inQueue.get(a.id) ?? 0) + (pendingByAgent.get(a.id) ?? 0),
    workflows: (automations ?? []).filter((x) => x.agent_id === a.id).map((x) => ({ id: x.id, name: x.name, icon: x.icon, enabled: x.enabled })),
  });

  const all = (agents ?? []).map(toBoard);
  const agentById = new Map(all.map((a) => [a.id, a]));
  const data: BoardData = {
    workspaceId: ws.id,
    mode: ws.supervisor_mode,
    canManage: canManage(session.role),
    left: LEFT.map((k) => all.find((a) => a.key === k)).filter(Boolean) as BoardAgent[],
    right: RIGHT.map((k) => all.find((a) => a.key === k)).filter(Boolean) as BoardAgent[],
    custom: all.filter((a) => a.key === "custom"),
    metrics: {
      working: metrics?.agents_working ?? 0,
      total: metrics?.agents_total ?? all.length,
      inFlight: (metrics?.tasks_in_flight ?? 0) + (approvals?.length ?? 0),
      handoffsToday: metrics?.handoffs_today ?? 0,
      needsOk: metrics?.needs_ok ?? 0,
      fixedByItself: metrics?.fixed_by_itself ?? 0,
      doneOnTimePct: metrics?.done_on_time_pct ?? null,
    },
    approvals: (approvals ?? []).map((p) => {
      const a = p.requested_by_agent_id ? agentById.get(p.requested_by_agent_id) : null;
      return {
        id: p.id,
        kind: p.kind,
        title: p.title,
        summary: p.summary,
        draftBody: p.draft_body,
        at: p.created_at,
        executionError: p.execution_error,
        agent: a ? { name: a.name, color: a.color, icon: a.icon } : null,
      };
    }),
    rules: (rules ?? []).map((r) => ({
      id: r.id,
      key: r.key,
      label: r.label,
      description: r.description,
      enabled: r.enabled,
      config: (r.config as Record<string, unknown>) ?? {},
    })),
    decisions: (decisions ?? []).map((d) => {
      const a = d.agent_id ? agentById.get(d.agent_id) : null;
      return { id: d.id, kind: d.kind, title: d.title, detail: d.detail, at: d.created_at, agent: a ? { color: a.color, icon: a.icon } : null };
    }),
  };

  return <SupervisorBoard data={data} />;
}
