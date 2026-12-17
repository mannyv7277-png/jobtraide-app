import "server-only";
import { db } from "@/lib/supervisor/store";
import { createRun } from "./executor";
import type { TriggerType } from "./schema";

export interface DispatchInput {
  workspaceId: string;
  triggerType: TriggerType;
  payload: Record<string, unknown>;
  /** One live run per workflow and subject (e.g. "quote:<id>"). */
  dedupeKey?: string | null;
}

function matchesConfig(config: Record<string, unknown>, payload: Record<string, unknown>): boolean {
  const channels = config.channels;
  if (Array.isArray(channels) && channels.length && typeof payload.channel === "string" && !channels.includes(payload.channel)) return false;
  if (Array.isArray(channels) && channels.length && typeof payload.channel !== "string") return false;
  const sources = config.sources;
  if (Array.isArray(sources) && sources.length && typeof payload.source === "string" && !sources.includes(payload.source)) return false;
  return true;
}

/**
 * workflow.dispatch (spec 14.3): start a run for every active workflow in the workspace with this
 * trigger whose automation is switched on. A disabled automation starts nothing.
 */
export async function dispatchTrigger(input: DispatchInput): Promise<{ runIds: string[]; skipped: string[] }> {
  const { data: workflows } = await db()
    .from("workflows")
    .select("id, name, owner_agent_id, trigger_config, automations(id, key, enabled, agent_id)")
    .eq("workspace_id", input.workspaceId)
    .eq("trigger_type", input.triggerType)
    .eq("status", "active");
  const runIds: string[] = [];
  const skipped: string[] = [];
  for (const wf of workflows ?? []) {
    const automation = (Array.isArray(wf.automations) ? wf.automations[0] : wf.automations) as
      { id: string; key: string; enabled: boolean; agent_id: string | null } | null | undefined;
    if (automation && !automation.enabled) {
      skipped.push(`${wf.name}: automation is off`);
      continue;
    }
    // Trigger node config (channels / sources) narrows which events start it.
    const cfg = (wf.trigger_config ?? {}) as Record<string, unknown>;
    if (!matchesConfig(cfg, input.payload)) {
      skipped.push(`${wf.name}: trigger filter`);
      continue;
    }
    const runId = await createRun({
      workspaceId: input.workspaceId,
      workflowId: wf.id,
      automationId: automation?.id ?? null,
      agentId: automation?.agent_id ?? wf.owner_agent_id,
      triggerType: input.triggerType,
      payload: input.payload,
      dedupeKey: input.dedupeKey ?? null,
    });
    if (runId) runIds.push(runId);
    else skipped.push(`${wf.name}: already running for this`);
  }
  return { runIds, skipped };
}

/** Is an automation switched on? Scheduled finders skip their queries when it's off. */
export async function automationEnabled(workspaceId: string, key: string): Promise<boolean> {
  const { data } = await db().from("automations").select("enabled").eq("workspace_id", workspaceId).eq("key", key).maybeSingle();
  return !!data?.enabled;
}
