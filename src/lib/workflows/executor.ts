import "server-only";
import { executeGuardedAction } from "@/lib/supervisor";
import { availableSlots } from "@/lib/agents/tools";
import { findOrCreateContact, ensureOpenEnquiry } from "@/lib/inbound/contacts";
import { db, ensureThread, loadAgentByKey, loadWorkspace, logDecision, notify, type FullWorkspace } from "@/lib/supervisor/store";
import type { Channel, GuardedAction, GuardResult } from "@/lib/supervisor/types";
import { BUSINESS_HOURS, localParts } from "@/lib/supervisor/time";
import { fromZonedTime, formatInTimeZone } from "date-fns-tz";
import type { Json } from "@/types/database";
import { buildContext, idsFrom, type RunIds } from "./context";
import { evalCondition, getPath, parseDuration, renderTemplate, type Clause, type Ctx } from "./render";
import { SUB_NODE_TYPES, WorkflowGraph, type WorkflowNode } from "./schema";

/**
 * Workflow executor (spec 14.3). A run walks the published graph from its trigger. State lives in
 * workflow_runs (cursor, context, resume_at, waiting_approval_id), so a run can stop at a Wait or an
 * approval and continue later — from an Inngest step.sleep / waitForEvent, or from the sweep when
 * Inngest isn't configured. Every customer-facing or money action goes through the guardrail.
 */

export interface RunContextState {
  ids: RunIds;
  trigger: { type: string; payload: Record<string, unknown> };
  nodes: Record<string, unknown>;
  parked?: { nodeId: string; stepId?: string; kind: "wait" | "await" | "approval"; decision?: "approve" | "decline"; await?: { event: string; key: string } };
  sample?: Record<string, unknown>;
  drafts?: { nodeId: string; channel: string; to: string; body: string; outcome: string }[];
  needed_human?: boolean;
}

type NodeResult =
  | { status: "done"; output: unknown; handle?: string; stepStatus?: "succeeded" | "skipped" }
  | { status: "park"; kind: "wait" | "await" | "approval"; resumeAt?: string; approvalId?: string; await?: { event: string; key: string }; output: unknown }
  | { status: "fail"; error: string };

export type AdvanceState =
  | { state: "done"; status: "succeeded" | "failed" | "cancelled" }
  | { state: "waiting"; resumeAt: string }
  | { state: "needs_approval"; approvalId: string }
  | { state: "busy" };

const MAX_NODES_PER_ADVANCE = 60;

interface Exec {
  ws: FullWorkspace;
  runId: string;
  workflowId: string | null;
  ownerAgentId: string | null;
  dryRun: boolean;
  state: RunContextState;
  startedAt: string;
  now: Date;
}

// ── run creation ──────────────────────────────────────────────────────────────────────────────

export async function createRun(input: {
  workspaceId: string;
  workflowId: string;
  automationId?: string | null;
  agentId?: string | null;
  triggerType: string;
  payload: Record<string, unknown>;
  dedupeKey?: string | null;
  dryRun?: boolean;
  sample?: Record<string, unknown>;
}): Promise<string | null> {
  const state: RunContextState = {
    ids: idsFrom(input.payload),
    trigger: { type: input.triggerType, payload: input.payload },
    nodes: {},
    ...(input.sample ? { sample: input.sample } : {}),
  };
  const { data, error } = await db()
    .from("workflow_runs")
    .insert({
      workspace_id: input.workspaceId,
      workflow_id: input.workflowId,
      automation_id: input.automationId ?? null,
      agent_id: input.agentId ?? null,
      status: "queued",
      trigger_event: input.triggerType,
      trigger_payload: input.payload as NonNullable<Json>,
      context: state as unknown as NonNullable<Json>,
      is_dry_run: !!input.dryRun,
      dedupe_key: input.dedupeKey ?? null,
    })
    .select("id")
    .single();
  if (error) {
    if (error.code === "23505") return null; // already running for this subject
    throw new Error(`Could not start workflow run: ${error.message}`);
  }
  return data.id;
}

// ── advancing ─────────────────────────────────────────────────────────────────────────────────

async function loadGraph(workflowId: string | null, dryRun: boolean): Promise<{ graph: WorkflowGraph; owner: string | null } | null> {
  if (!workflowId) return null;
  const { data } = await db().from("workflows").select("graph_json, published_graph_json, owner_agent_id").eq("id", workflowId).maybeSingle();
  if (!data) return null;
  // Dry runs test the graph being edited; live runs use the published version.
  const raw = dryRun ? data.graph_json : (data.published_graph_json ?? data.graph_json);
  const parsed = WorkflowGraph.safeParse(raw);
  return parsed.success ? { graph: parsed.data, owner: data.owner_agent_id } : null;
}

/**
 * Run nodes until the run finishes or parks. Claims the run atomically, so two workers (an Inngest
 * step and the sweep) never advance the same run at once.
 */
export async function advanceRun(runId: string, opts: { now?: Date } = {}): Promise<AdvanceState> {
  const now = opts.now ?? new Date();
  const { data: claimed } = await db()
    .from("workflow_runs")
    .update({ status: "running", resume_at: null })
    .eq("id", runId)
    .in("status", ["queued", "waiting"])
    .or(`resume_at.is.null,resume_at.lte.${now.toISOString()}`)
    .select("id, workspace_id, workflow_id, cursor, context, is_dry_run, started_at, status, automations(enabled)")
    .maybeSingle();
  if (!claimed) return { state: "busy" };
  // Switching an automation off stops its runs, including ones already waiting (spec 9.3).
  const auto = claimed.automations as { enabled: boolean } | null;
  if (!claimed.is_dry_run && auto && !auto.enabled) {
    await db().from("workflow_runs").update({ status: "cancelled", finished_at: now.toISOString(), error: "Automation switched off" }).eq("id", runId);
    return { state: "done", status: "cancelled" };
  }

  const ws = await loadWorkspace(claimed.workspace_id);
  const loaded = await loadGraph(claimed.workflow_id, claimed.is_dry_run);
  if (!ws || !loaded) {
    await finish(runId, "failed", "Workflow or workspace not found", {} as RunContextState, null);
    return { state: "done", status: "failed" };
  }
  const { graph } = loaded;
  const state = (claimed.context ?? {}) as unknown as RunContextState;
  state.nodes ??= {};
  state.ids ??= {};
  const ex: Exec = {
    ws,
    runId,
    workflowId: claimed.workflow_id,
    ownerAgentId: loaded.owner,
    dryRun: claimed.is_dry_run,
    state,
    startedAt: claimed.started_at,
    now,
  };

  let cursor = [...(claimed.cursor ?? [])];
  if (!cursor.length && !Object.keys(state.nodes).length && !state.parked) {
    const t = graph.nodes.find((n) => n.type === "trigger");
    if (!t) {
      await finish(runId, "failed", "No trigger", state, null);
      return { state: "done", status: "failed" };
    }
    cursor = [t.id];
  }

  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  let processed = 0;
  while (cursor.length) {
    if (processed++ >= MAX_NODES_PER_ADVANCE) {
      await finish(runId, "failed", "Too many steps (loop?)", state, null);
      return { state: "done", status: "failed" };
    }
    const nodeId = cursor.shift()!;
    const node = byId.get(nodeId);
    if (!node || SUB_NODE_TYPES.has(node.type)) continue;

    const parked = state.parked?.nodeId === nodeId ? state.parked : undefined;
    const stepId = parked?.stepId ?? (await startStep(ex, node));
    let res: NodeResult;
    try {
      res = await runNode(ex, node, graph, parked);
    } catch (e) {
      res = { status: "fail", error: e instanceof Error ? e.message : String(e) };
    }
    if (parked) delete state.parked;

    if (res.status === "fail") {
      await endStep(stepId, "failed", null, res.error);
      await finish(runId, "failed", `${node.data.label}: ${res.error}`, state, cursor);
      return { state: "done", status: "failed" };
    }
    if (res.status === "park") {
      state.parked = { nodeId, stepId, kind: res.kind, ...(res.await ? { await: res.await } : {}) };
      if (res.kind === "approval") state.needed_human = true;
      await endStep(stepId, res.kind === "approval" ? "needs_approval" : "waiting", res.output, null, false);
      await db()
        .from("workflow_runs")
        .update({
          status: res.kind === "approval" ? "needs_approval" : "waiting",
          cursor: [nodeId, ...cursor],
          context: state as unknown as NonNullable<Json>,
          resume_at: res.resumeAt ?? null,
          waiting_approval_id: res.approvalId ?? null,
          needed_human: !!state.needed_human,
        })
        .eq("id", runId);
      return res.kind === "approval" ? { state: "needs_approval", approvalId: res.approvalId! } : { state: "waiting", resumeAt: res.resumeAt! };
    }

    state.nodes[nodeId] = res.output ?? null;
    await endStep(stepId, res.stepStatus ?? "succeeded", res.output, null);
    const handle = res.handle ?? "out";
    const next = graph.edges
      .filter((e) => e.source === nodeId && (e.sourceHandle || "out") === handle && !SUB_NODE_TYPES.has(byId.get(e.source)?.type ?? "end"))
      .map((e) => e.target);
    cursor.push(...next.filter((id) => !cursor.includes(id)));
    // Persist progress so a crash resumes after the last finished node.
    await db()
      .from("workflow_runs")
      .update({ cursor, context: state as unknown as NonNullable<Json> })
      .eq("id", runId);
  }

  await finish(runId, "succeeded", null, state, []);
  return { state: "done", status: "succeeded" };
}

async function startStep(ex: Exec, node: WorkflowNode): Promise<string> {
  const { data } = await db()
    .from("workflow_run_steps")
    .insert({
      workspace_id: ex.ws.id,
      run_id: ex.runId,
      node_id: node.id,
      node_type: node.type,
      status: "running",
      input: { label: node.data.label, config: node.data.config } as NonNullable<Json>,
    })
    .select("id")
    .single();
  return data!.id;
}

async function endStep(
  stepId: string,
  status: "succeeded" | "skipped" | "failed" | "waiting" | "needs_approval",
  output: unknown,
  error: string | null,
  finished = true,
) {
  await db()
    .from("workflow_run_steps")
    .update({
      status,
      output: (output ?? null) as Json,
      error,
      ...(finished ? { finished_at: new Date().toISOString() } : {}),
    })
    .eq("id", stepId);
}

async function finish(runId: string, status: "succeeded" | "failed" | "cancelled", error: string | null, state: RunContextState, cursor: string[] | null) {
  let pipeline: number | null = null;
  if (state.ids?.enquiryId) {
    const { data } = await db().from("enquiries").select("estimated_value_cents, budget_cents").eq("id", state.ids.enquiryId).maybeSingle();
    pipeline = data?.estimated_value_cents ?? data?.budget_cents ?? null;
  } else if (state.ids?.quoteId) {
    const { data } = await db().from("quotes").select("total_cents").eq("id", state.ids.quoteId).maybeSingle();
    pipeline = data?.total_cents ?? null;
  }
  await db()
    .from("workflow_runs")
    .update({
      status,
      error,
      finished_at: new Date().toISOString(),
      cursor: cursor ?? [],
      context: state as unknown as NonNullable<Json>,
      waiting_approval_id: null,
      resume_at: null,
      needed_human: !!state.needed_human,
      pipeline_value_cents: pipeline,
    })
    .eq("id", runId);
}

// ── nodes ─────────────────────────────────────────────────────────────────────────────────────

async function context(ex: Exec): Promise<Ctx> {
  return buildContext(ex.ws, ex.state.ids, { startedAt: ex.startedAt, trigger: ex.state.trigger.payload, nodes: ex.state.nodes, sample: ex.state.sample });
}

async function agentIdFor(ex: Exec, cfg: Record<string, unknown>): Promise<string | undefined> {
  if (typeof cfg.agent_key === "string") {
    const a = await loadAgentByKey(ex.ws.id, cfg.agent_key);
    if (a) return a.id;
  }
  return ex.ownerAgentId ?? undefined;
}

function guardCtx(ex: Exec, agentId?: string) {
  return { workspaceId: ex.ws.id, agentId, runId: ex.dryRun ? undefined : ex.runId, dryRun: ex.dryRun, source: "workflow" as const, now: ex.now };
}

/** Turn a guard result into a node result (approval parks the run; blocked is skipped, not fatal). */
function fromGuard(ex: Exec, r: GuardResult, output: Record<string, unknown> = {}): NodeResult {
  switch (r.outcome) {
    case "executed":
      return { status: "done", output: { ...output, outcome: "executed", result: r.result } };
    case "queued_quiet_hours":
      return { status: "done", output: { ...output, outcome: "queued_quiet_hours", send_at: r.sendAt } };
    case "needs_approval":
      return { status: "park", kind: "approval", approvalId: r.approvalId, output: { ...output, outcome: "needs_approval", approval_id: r.approvalId } };
    case "blocked":
      return { status: "done", stepStatus: "skipped", output: { ...output, outcome: "blocked", reason: r.reason, rule: r.rule } };
    case "failed":
      return { status: "fail", error: r.error };
    case "dry_run":
      return { status: "done", output: { ...output, outcome: "dry_run", would_be: r.preview.wouldBe, reason: r.preview.reason, send_at: r.preview.sendAt } };
  }
}

/** After an approval decision: approved continues on "out", declined ends this branch. */
function resumeFromApproval(parked: NonNullable<RunContextState["parked"]>, output: Record<string, unknown> = {}): NodeResult {
  if (parked.decision === "approve") return { status: "done", output: { ...output, decision: "approved" } };
  return { status: "done", stepStatus: "skipped", handle: "__declined__", output: { ...output, decision: parked.decision ?? "expired" } };
}

async function runNode(ex: Exec, node: WorkflowNode, graph: WorkflowGraph, parked?: RunContextState["parked"]): Promise<NodeResult> {
  const cfg = (node.data.config ?? {}) as Record<string, unknown>;
  switch (node.type) {
    case "trigger":
      return { status: "done", output: { trigger: ex.state.trigger.type, payload: ex.state.trigger.payload } };
    case "end":
      return { status: "done", output: null };
    case "condition": {
      const ctx = await context(ex);
      const r = evalCondition(cfg as { logic?: "and" | "or"; clauses?: Clause[] }, ctx);
      return { status: "done", handle: r.result ? "true" : "false", output: r };
    }
    case "wait": {
      if (parked) return { status: "done", output: { waited: true } };
      if (cfg.until === "event") {
        const timeout = parseDuration(cfg.timeout) ?? 2 * 86_400_000;
        const key = String(getPath(await context(ex), String(cfg.key ?? "ids.contactId")) ?? "");
        if (ex.dryRun) return { status: "done", output: { would_wait_for: cfg.event } };
        return {
          status: "park",
          kind: "await",
          resumeAt: new Date(ex.now.getTime() + timeout).toISOString(),
          await: { event: String(cfg.event), key },
          output: { waiting_for: cfg.event },
        };
      }
      const ms = parseDuration(cfg.duration) ?? 0;
      const until = new Date(ex.now.getTime() + ms).toISOString();
      if (ex.dryRun || ms <= 0) return { status: "done", output: { would_wait: cfg.duration, until } };
      return { status: "park", kind: "wait", resumeAt: until, output: { until } };
    }
    case "approval": {
      if (parked) {
        const r = resumeFromApproval(parked);
        return r.status === "done" ? { ...r, handle: parked.decision === "approve" ? "approved" : "declined" } : r;
      }
      const ctx = await context(ex);
      const title = renderTemplate(String(cfg.title ?? node.data.label), ctx) || node.data.label;
      const summary = renderTemplate(String(cfg.summary ?? ""), ctx);
      if (ex.dryRun) return { status: "done", handle: "approved", output: { would_ask: title, summary, assumed: "approved" } };
      const agentId = await agentIdFor(ex, cfg);
      const r = await executeGuardedAction(
        { type: "request_approval", kind: "other", title, summary, action: { type: "continue_workflow", runId: ex.runId } },
        guardCtx(ex, agentId),
      );
      const out = fromGuard(ex, r, { title });
      // Approval nodes always wait for the owner, whatever the guard returns.
      if (out.status === "done" && r.outcome !== "needs_approval") return { ...out, handle: "declined" };
      return out;
    }
    case "channel_action":
      return channelAction(ex, node, cfg, parked);
    case "crm_action":
      return crmAction(ex, node, cfg, parked);
    case "calendar_action":
      return calendarAction(ex, node, cfg, parked);
    case "ai_agent":
      return aiAgent(ex, node, cfg, graph, parked);
    case "handoff":
      return handoff(ex, cfg, parked);
    default:
      return { status: "done", stepStatus: "skipped", output: null };
  }
}

async function preferredChannel(ex: Exec, ctx: Ctx, cfg: Record<string, unknown>): Promise<Channel | null> {
  const c = ctx.contact as { phone?: string | null; email?: string | null; preferred_channel?: string | null; sms_opted_out_at?: string | null } | null;
  const wanted = String(cfg.channel ?? "preferred");
  if (wanted !== "preferred") return wanted as Channel;
  if (ex.state.ids.threadId) {
    const { data } = await db().from("threads").select("channel").eq("id", ex.state.ids.threadId).maybeSingle();
    if (data && data.channel !== "internal" && data.channel !== "voice")
      return (data.channel === "web" ? (c?.phone ? "sms" : "email") : data.channel) as Channel;
  }
  if (c?.preferred_channel && ["sms", "whatsapp", "email"].includes(c.preferred_channel)) return c.preferred_channel as Channel;
  if (c?.phone && !c.sms_opted_out_at) return "sms";
  if (c?.email) return "email";
  return c?.phone ? "sms" : null;
}

async function channelAction(ex: Exec, node: WorkflowNode, cfg: Record<string, unknown>, parked?: RunContextState["parked"]): Promise<NodeResult> {
  if (parked) return resumeFromApproval(parked);
  const ctx = await context(ex);
  const body = renderTemplate(String(cfg.template ?? ""), ctx);
  if (!body) return { status: "done", stepStatus: "skipped", output: { reason: "Empty message" } };
  const channel = await preferredChannel(ex, ctx, cfg);
  const contactId = ex.state.ids.contactId;
  if (!contactId || !channel) {
    if (ex.dryRun) {
      (ex.state.drafts ??= []).push({ nodeId: node.id, channel: channel ?? "sms", to: "(sample contact)", body, outcome: "would send" });
      return { status: "done", output: { channel, body, outcome: "dry_run" } };
    }
    return { status: "done", stepStatus: "skipped", output: { reason: "No contact or channel to send on", body } };
  }

  const isTextBack = cfg.purpose === "missed_call_text_back" && ex.state.ids.callLogId;
  if (isTextBack && !ex.dryRun) {
    const { data: call } = await db().from("call_logs").select("text_back_sent_at").eq("id", ex.state.ids.callLogId!).maybeSingle();
    if (call?.text_back_sent_at) return { status: "done", stepStatus: "skipped", output: { reason: "Already texted back" } };
  }

  const threadId = ex.dryRun ? ex.state.ids.threadId : await ensureThread(ex.ws.id, contactId, channel, { enquiryId: ex.state.ids.enquiryId });
  if (threadId && !ex.state.ids.threadId) ex.state.ids.threadId = threadId;
  const agentId = await agentIdFor(ex, cfg);
  const action: GuardedAction = {
    type: "send_message",
    channel,
    contactId,
    threadId: threadId ?? undefined,
    body,
    transactional: !!isTextBack,
    metadata: {
      ...(isTextBack ? { text_back_call_id: ex.state.ids.callLogId } : {}),
      ...(cfg.marketing ? { marketing: true } : {}),
    },
  };
  const r = await executeGuardedAction(action, guardCtx(ex, agentId));
  const contact = ctx.contact as { display_name?: string } | null;
  if (ex.dryRun)
    (ex.state.drafts ??= []).push({
      nodeId: node.id,
      channel,
      to: contact?.display_name ?? "contact",
      body,
      outcome: r.outcome === "dry_run" ? r.preview.wouldBe : r.outcome,
    });
  return fromGuard(ex, r, { channel, body });
}

async function crmAction(ex: Exec, node: WorkflowNode, cfg: Record<string, unknown>, parked?: RunContextState["parked"]): Promise<NodeResult> {
  if (parked) return resumeFromApproval(parked);
  const action = String(cfg.action ?? "");
  const params = (cfg.params ?? {}) as Record<string, unknown>;
  const ctx = await context(ex);
  const ids = ex.state.ids;
  const agentId = await agentIdFor(ex, { ...cfg, agent_key: params.agent_key ?? cfg.agent_key });
  const r = (s: unknown) => renderTemplate(String(s ?? ""), ctx);

  switch (action) {
    case "create_contact": {
      if (ids.contactId) return { status: "done", output: { contact_id: ids.contactId, created: false } };
      const lead = (ex.state.trigger.payload.lead ?? {}) as { name?: string; phone?: string; email?: string; zip?: string };
      if (ex.dryRun) return { status: "done", output: { would_create: lead } };
      const c = await findOrCreateContact({
        workspaceId: ex.ws.id,
        fullName: lead.name,
        phone: lead.phone,
        email: lead.email,
        zip: lead.zip,
        source: String(ex.state.trigger.payload.source ?? "workflow"),
        channel: "web",
      });
      ids.contactId = c.id;
      return { status: "done", output: { contact_id: c.id, created: c.created } };
    }
    case "create_enquiry": {
      if (!ids.contactId)
        return ex.dryRun
          ? { status: "done", output: { would_create: "enquiry" } }
          : { status: "done", stepStatus: "skipped", output: { reason: "No contact" } };
      if (ex.dryRun) return { status: "done", output: { enquiry_id: ids.enquiryId ?? "(new)", stage: params.stage_key } };
      const e = ids.enquiryId
        ? { id: ids.enquiryId, created: false }
        : await ensureOpenEnquiry(ex.ws.id, ids.contactId, String(ex.state.trigger.payload.summary ?? "New enquiry"));
      ids.enquiryId = e.id;
      if (e.created && typeof params.stage_key === "string")
        await executeGuardedAction({ type: "update_stage", enquiryId: e.id, stageKey: params.stage_key }, guardCtx(ex, agentId));
      return { status: "done", output: { enquiry_id: e.id, created: e.created } };
    }
    case "set_stage": {
      if (!ids.enquiryId) return { status: "done", stepStatus: "skipped", output: { reason: "No enquiry" } };
      return fromGuard(
        ex,
        await executeGuardedAction({ type: "update_stage", enquiryId: ids.enquiryId, stageKey: String(params.stage_key) }, guardCtx(ex, agentId)),
      );
    }
    case "add_tag": {
      if (!ids.contactId) return { status: "done", stepStatus: "skipped", output: { reason: "No contact" } };
      const tag = r(params.tag);
      if (ex.dryRun || !tag) return { status: "done", output: { would_tag: tag } };
      const { data: c } = await db().from("contacts").select("tags").eq("id", ids.contactId).maybeSingle();
      const tags = Array.from(new Set([...(c?.tags ?? []), tag]));
      await db().from("contacts").update({ tags }).eq("workspace_id", ex.ws.id).eq("id", ids.contactId);
      return { status: "done", output: { tags } };
    }
    case "create_task": {
      const title = r(params.title) || node.data.label;
      return fromGuard(
        ex,
        await executeGuardedAction(
          {
            type: "create_task",
            title,
            description: r(params.description) || undefined,
            priority: (["low", "normal", "high", "urgent"].includes(String(params.priority)) ? params.priority : "normal") as "normal",
            contactId: ids.contactId,
            enquiryId: ids.enquiryId,
            jobId: ids.jobId,
          },
          guardCtx(ex, agentId),
        ),
        { title },
      );
    }
    case "notify": {
      const title = r(params.title) || node.data.label;
      const body = r(params.body);
      const link = ids.threadId
        ? `/enquiries?t=${ids.threadId}`
        : ids.quoteId
          ? "/quote-review"
          : ids.invoiceId
            ? "/invoices"
            : ids.contactId
              ? `/clients/${ids.contactId}`
              : "/tasks";
      if (!ex.dryRun) await notify(ex.ws.id, title, body, link);
      return { status: "done", output: { title, body, link, ...(ex.dryRun ? { would_notify: true } : {}) } };
    }
    case "assign_agent": {
      const target = await loadAgentByKey(ex.ws.id, String(params.agent_key ?? "lead_responder"));
      if (!target) return { status: "done", stepStatus: "skipped", output: { reason: "Agent not found" } };
      if (ex.dryRun) return { status: "done", output: { would_assign: target.name } };
      const who = (ctx.contact as { display_name?: string } | null)?.display_name ?? "a contact";
      if (ids.threadId) await db().from("threads").update({ assigned_agent_id: target.id }).eq("workspace_id", ex.ws.id).eq("id", ids.threadId);
      if (ids.enquiryId) await db().from("enquiries").update({ assigned_agent_id: target.id }).eq("workspace_id", ex.ws.id).eq("id", ids.enquiryId);
      const what = ex.state.trigger.type.replace(/_/g, " ");
      await db()
        .from("agents")
        .update({ status: "working", current_task: `Qualifying ${who} · ${what}`.slice(0, 200) })
        .eq("id", target.id);
      await logDecision({ workspaceId: ex.ws.id, agentId: target.id, kind: "routed", title: `Gave the ${target.name} a ${what}`, detail: who });
      return { status: "done", output: { agent: target.name } };
    }
    case "propose_late_fee": {
      if (!ids.invoiceId) return { status: "done", stepStatus: "skipped", output: { reason: "No invoice" } };
      const pct = Number(params.fee_pct ?? 2);
      return fromGuard(
        ex,
        await executeGuardedAction(
          { type: "apply_late_fee", invoiceId: ids.invoiceId, feePct: pct, reason: "Invoice is 7+ days overdue" },
          guardCtx(ex, agentId),
        ),
        { fee_pct: pct },
      );
    }
    case "mark_sent":
      return markSent(ex, String(params.entity ?? ""), r(params.field));
    default:
      return { status: "done", stepStatus: "skipped", output: { reason: `Unknown action ${action}` } };
  }
}

async function markSent(ex: Exec, entity: string, field: string): Promise<NodeResult> {
  const ids = ex.state.ids;
  const now = new Date().toISOString();
  if (ex.dryRun) return { status: "done", output: { would_mark: entity } };
  const q = db();
  switch (entity) {
    case "appointment":
      if (ids.appointmentId && (field === "reminder_24h_sent_at" || field === "reminder_morning_sent_at"))
        await q
          .from("appointments")
          .update(field === "reminder_24h_sent_at" ? { reminder_24h_sent_at: now } : { reminder_morning_sent_at: now })
          .eq("workspace_id", ex.ws.id)
          .eq("id", ids.appointmentId);
      break;
    case "job_update":
      if (ids.jobId) {
        await q
          .from("job_updates")
          .update({ shared_with_client_at: now })
          .eq("workspace_id", ex.ws.id)
          .eq("job_id", ids.jobId)
          .is("shared_with_client_at", null);
        await q.from("jobs").update({ last_client_update_at: now }).eq("workspace_id", ex.ws.id).eq("id", ids.jobId);
      }
      break;
    case "invoice":
      if (ids.invoiceId) {
        const { data } = await q.from("invoices").select("reminder_count").eq("id", ids.invoiceId).maybeSingle();
        await q
          .from("invoices")
          .update({ reminder_count: (data?.reminder_count ?? 0) + 1, last_reminder_at: now })
          .eq("workspace_id", ex.ws.id)
          .eq("id", ids.invoiceId);
      }
      break;
    case "receipt":
      if (ids.invoiceId) await q.from("invoices").update({ receipt_sent_at: now }).eq("workspace_id", ex.ws.id).eq("id", ids.invoiceId);
      break;
    case "review":
      if (ids.reviewId) await q.from("reviews").update({ replied_at: now }).eq("workspace_id", ex.ws.id).eq("id", ids.reviewId);
      break;
  }
  return { status: "done", output: { marked: entity } };
}

/** Next working day at the same local time, for weather moves. */
export function nextWorkingDaySameTime(startsAt: Date, timeZone: string): Date {
  const hm = formatInTimeZone(startsAt, timeZone, "HH:mm");
  let probe = new Date(startsAt.getTime() + 86_400_000);
  for (let i = 0; i < 7; i++) {
    if (BUSINESS_HOURS.days.includes(localParts(probe, timeZone).dow)) break;
    probe = new Date(probe.getTime() + 86_400_000);
  }
  return fromZonedTime(`${formatInTimeZone(probe, timeZone, "yyyy-MM-dd")}T${hm}:00`, timeZone);
}

async function calendarAction(ex: Exec, node: WorkflowNode, cfg: Record<string, unknown>, parked?: RunContextState["parked"]): Promise<NodeResult> {
  if (parked) return resumeFromApproval(parked);
  const ids = ex.state.ids;
  const ctx = await context(ex);
  const agentId = await agentIdFor(ex, { agent_key: cfg.agent_key ?? "scheduler", ...cfg });
  const action = String(cfg.action ?? "offer_slots");

  if (action === "reschedule") {
    if (!ids.appointmentId) return { status: "done", stepStatus: "skipped", output: { reason: "No appointment" } };
    const appt = ctx.appointment as { starts_at: string; title: string; contact_id: string; date: string; time: string } | null;
    if (!appt) return { status: "done", stepStatus: "skipped", output: { reason: "Appointment not found" } };
    const newStart = nextWorkingDaySameTime(new Date(appt.starts_at), ex.ws.timezone);
    const newLabel = formatInTimeZone(newStart, ex.ws.timezone, "EEEE, MMM d 'at' h:mm a");
    const reason = String((ex.state.trigger.payload as { reason?: string }).reason ?? "Bad weather forecast");
    const inner: GuardedAction = { type: "reschedule_appointment", appointmentId: ids.appointmentId, newStartsAt: newStart.toISOString(), reason };
    const contactId = ids.contactId ?? appt.contact_id;
    const first = (ctx.contact as { first_name?: string } | null)?.first_name ?? "there";
    const followUp = cfg.notify_client
      ? {
          channel: ((await preferredChannel(ex, ctx, {})) ?? "sms") as Channel,
          contactId,
          body: `Hi ${first}, ${reason.toLowerCase()} so we'd like to move ${appt.title} to ${newLabel}. Reply here if that doesn't work.`,
        }
      : undefined;
    const g: GuardedAction = cfg.require_approval
      ? {
          type: "request_approval",
          kind: "reschedule",
          title: `Move ${appt.title} to ${newLabel}?`,
          summary: `${reason}. The client is told once you approve.`,
          action: inner,
          followUpMessage: followUp,
        }
      : inner;
    return fromGuard(ex, await executeGuardedAction(g, guardCtx(ex, agentId)), { new_starts_at: newStart.toISOString(), new_label: newLabel, reason });
  }

  // offer_slots / book: pick the earliest open slot and book it (the customer can ask to move it).
  const duration = Number(cfg.duration_minutes ?? 60);
  const slots = await availableSlots(ex.ws, ex.now, new Date(ex.now.getTime() + 14 * 86_400_000), duration, ex.now);
  if (!slots.length) return { status: "done", stepStatus: "skipped", output: { slots: [], reason: "No open slots in the next 2 weeks" } };
  const slot = slots[0]!;
  if (!ids.contactId) return { status: "done", output: { slots: slots.slice(0, 3), would_book: slot.label } };
  const name = (ctx.contact as { display_name?: string } | null)?.display_name ?? "";
  const visit = (ctx.terminology as Record<string, string>).site_visit;
  const r = await executeGuardedAction(
    {
      type: "book_appointment",
      contactId: ids.contactId,
      enquiryId: ids.enquiryId,
      startsAt: slot.starts_at,
      endsAt: slot.ends_at,
      kind: "site_visit",
      title: `${visit.charAt(0).toUpperCase()}${visit.slice(1)} · ${name}`,
    },
    guardCtx(ex, agentId),
  );
  if (r.outcome === "executed") {
    const appointmentId = (r.result as { appointmentId?: string }).appointmentId;
    if (appointmentId) ids.appointmentId = appointmentId;
  }
  if (r.outcome === "dry_run" || ex.dryRun) {
    // Let later nodes in a dry run render the slot ({{appointment.time}}).
    ex.state.sample = {
      ...(ex.state.sample ?? {}),
      appointment: {
        title: visit,
        starts_at: slot.starts_at,
        date: formatInTimeZone(new Date(slot.starts_at), ex.ws.timezone, "EEEE, MMM d"),
        time: formatInTimeZone(new Date(slot.starts_at), ex.ws.timezone, "h:mm a"),
      },
    };
  }
  return fromGuard(ex, r, { slot: slot.label, starts_at: slot.starts_at });
}

async function aiAgent(
  ex: Exec,
  node: WorkflowNode,
  cfg: Record<string, unknown>,
  graph: WorkflowGraph,
  parked?: RunContextState["parked"],
): Promise<NodeResult> {
  if (parked) {
    if (parked.kind === "approval") return resumeFromApproval(parked);
    const { data } = ex.state.ids.enquiryId
      ? await db().from("enquiries").select("qualified, in_service_area").eq("id", ex.state.ids.enquiryId).maybeSingle()
      : { data: null };
    return { status: "done", output: { qualified: data?.qualified ?? null, in_service_area: data?.in_service_area ?? null, waited: true } };
  }
  const subs = graph.edges
    .filter((e) => e.target === node.id && ["model", "memory", "tool"].includes(e.targetHandle ?? ""))
    .map((e) => graph.nodes.find((n) => n.id === e.source))
    .filter(Boolean)
    .map((n) => ({ type: n!.type, label: n!.data.label, config: n!.data.config }));
  const agentKey = String(cfg.agent_key ?? "lead_responder");
  const agent = await loadAgentByKey(ex.ws.id, agentKey);
  if (!agent) return { status: "done", stepStatus: "skipped", output: { reason: `No ${agentKey} agent` } };
  if (!ex.state.ids.threadId && ex.state.ids.contactId && !ex.dryRun) {
    const { data: t } = await db()
      .from("threads")
      .select("id")
      .eq("workspace_id", ex.ws.id)
      .eq("contact_id", ex.state.ids.contactId)
      .order("last_message_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (t) ex.state.ids.threadId = t.id;
  }
  if (!ex.state.ids.threadId) {
    return {
      status: "done",
      output: {
        agent: agent.name,
        goal: cfg.goal,
        would_reply: true,
        sub_nodes: subs,
        note: "No conversation in this test; the agent replies on the real thread",
      },
    };
  }
  const { runAgentTurn } = await import("@/lib/agents/runtime");
  const mode = String(cfg.mode ?? "qualify");
  const { data: thread } = await db().from("threads").select("assigned_agent_id, ai_enabled").eq("id", ex.state.ids.threadId).maybeSingle();
  const turn = await runAgentTurn({
    workspaceId: ex.ws.id,
    agentId: mode === "reply" && thread?.assigned_agent_id ? thread.assigned_agent_id : agent.id,
    threadId: ex.state.ids.threadId,
    trigger: { type: ex.state.trigger.type, payload: { ...ex.state.trigger.payload, goal: cfg.goal, prompt_override: cfg.prompt_override } },
    runId: ex.dryRun ? undefined : ex.runId,
    dryRun: ex.dryRun,
    now: ex.now,
  });
  const output = {
    agent: agent.name,
    goal: cfg.goal,
    reply: turn.replyText ?? null,
    summary: turn.summary,
    skipped: turn.skipped ?? null,
    outcomes: turn.outcomes.map((o) => ({ action: o.action.type, outcome: o.result.outcome })),
    sub_nodes: subs,
  };
  if (ex.dryRun && turn.replyText) {
    const contact = (await context(ex)).contact as { display_name?: string } | null;
    (ex.state.drafts ??= []).push({ nodeId: node.id, channel: "thread", to: contact?.display_name ?? "contact", body: turn.replyText, outcome: "would reply" });
  }
  if (turn.outcomes.some((o) => o.result.outcome === "needs_approval")) ex.state.needed_human = true;

  // Qualify mode: wait (up to the timeout) for the conversation to qualify the lead.
  if (mode === "qualify" && !ex.dryRun && ex.state.ids.enquiryId && cfg.wait_for_qualification !== false) {
    const { data } = await db().from("enquiries").select("qualified").eq("id", ex.state.ids.enquiryId).maybeSingle();
    if (data?.qualified == null && !turn.skipped) {
      const timeout = parseDuration(cfg.timeout ?? "2d") ?? 2 * 86_400_000;
      return {
        status: "park",
        kind: "await",
        resumeAt: new Date(ex.now.getTime() + timeout).toISOString(),
        await: { event: "lead/qualified", key: ex.state.ids.enquiryId },
        output: { ...output, waiting_for: "qualification" },
      };
    }
  }
  return { status: "done", output };
}

async function handoff(ex: Exec, cfg: Record<string, unknown>, parked?: RunContextState["parked"]): Promise<NodeResult> {
  if (parked) return resumeFromApproval(parked);
  const ids = ex.state.ids;
  const reason = String(cfg.reason ?? "Handed off by workflow");
  if (cfg.target === "human") {
    return fromGuard(
      ex,
      await executeGuardedAction(
        { type: "handoff_to_human", reason, urgency: "normal", threadId: ids.threadId, contactId: ids.contactId },
        guardCtx(ex, ex.ownerAgentId ?? undefined),
      ),
      { to: "human" },
    );
  }
  if (!ids.contactId) return { status: "done", output: { would_hand_to: cfg.agent_key } };
  return fromGuard(
    ex,
    await executeGuardedAction(
      { type: "handoff_to_agent", agentKey: String(cfg.agent_key ?? "nurture"), contactId: ids.contactId, threadId: ids.threadId, reason },
      guardCtx(ex, ex.ownerAgentId ?? undefined),
    ),
    { to: cfg.agent_key },
  );
}

// ── resuming ──────────────────────────────────────────────────────────────────────────────────

/** An approval a run is waiting on was decided (or expired): record it and let the run continue. */
export async function resolveRunApproval(approvalId: string, decision: "approve" | "decline" | "expire"): Promise<string[]> {
  const { data: runs } = await db().from("workflow_runs").select("id, context").eq("waiting_approval_id", approvalId).eq("status", "needs_approval");
  const resumed: string[] = [];
  for (const run of runs ?? []) {
    const state = run.context as unknown as RunContextState;
    if (state.parked) state.parked.decision = decision === "approve" ? "approve" : "decline";
    const { data: ok } = await db()
      .from("workflow_runs")
      .update({ status: "waiting", resume_at: null, waiting_approval_id: null, context: state as unknown as NonNullable<Json> })
      .eq("id", run.id)
      .eq("status", "needs_approval")
      .select("id")
      .maybeSingle();
    if (ok) resumed.push(run.id);
  }
  return resumed;
}

/** Something a parked run awaits happened (e.g. lead/qualified for an enquiry): wake it now. */
export async function wakeAwaitingRuns(workspaceId: string, event: string, key: string): Promise<string[]> {
  const { data: runs } = await db()
    .from("workflow_runs")
    .select("id")
    .eq("workspace_id", workspaceId)
    .eq("status", "waiting")
    .contains("context", { parked: { await: { event, key } } });
  const ids = (runs ?? []).map((r) => r.id);
  if (ids.length) await db().from("workflow_runs").update({ resume_at: new Date().toISOString() }).in("id", ids).eq("status", "waiting");
  return ids;
}

/** Runs whose wait is over (or that are queued and nobody picked up). Used by the sweep. */
export async function dueRunIds(now = new Date(), limit = 50): Promise<string[]> {
  const { data } = await db()
    .from("workflow_runs")
    .select("id")
    .eq("status", "waiting")
    .eq("is_dry_run", false)
    .lte("resume_at", now.toISOString())
    .order("resume_at")
    .limit(limit);
  const { data: resumedNoTime } = await db()
    .from("workflow_runs")
    .select("id")
    .eq("status", "waiting")
    .is("resume_at", null)
    .eq("is_dry_run", false)
    .limit(limit);
  const stale = new Date(now.getTime() - 5 * 60_000).toISOString();
  const { data: queued } = await db()
    .from("workflow_runs")
    .select("id")
    .eq("status", "queued")
    .not("workflow_id", "is", null)
    .lte("started_at", stale)
    .limit(limit);
  return [...new Set([...(data ?? []), ...(resumedNoTime ?? []), ...(queued ?? [])].map((r) => r.id))];
}

/** Cancel live runs of an automation for a contact (stop_sequence, "they replied"). */
export async function cancelRunsForContact(workspaceId: string, contactId: string, automationKey?: string): Promise<number> {
  let q = db()
    .from("workflow_runs")
    .select("id, automations(key)")
    .eq("workspace_id", workspaceId)
    .in("status", ["waiting", "queued", "needs_approval"])
    .contains("context", { ids: { contactId } });
  q = q.not("automation_id", "is", null);
  const { data } = await q;
  const ids = (data ?? [])
    .filter((r) => !automationKey || automationKey === "all" || (r.automations as { key?: string } | null)?.key === automationKey)
    .map((r) => r.id);
  if (ids.length) await db().from("workflow_runs").update({ status: "cancelled", finished_at: new Date().toISOString(), resume_at: null }).in("id", ids);
  return ids.length;
}

// ── dry run ───────────────────────────────────────────────────────────────────────────────────

export interface DryRunResult {
  runId: string;
  status: string;
  error: string | null;
  steps: { node_id: string; node_type: string; status: string; output: unknown; error: string | null; label: string }[];
  drafts: NonNullable<RunContextState["drafts"]>;
}

/** Test workflow (spec 9.6): no sends, no calendar writes; every step and draft is reported. */
export async function dryRunWorkflow(input: {
  workspaceId: string;
  workflowId: string;
  payload: Record<string, unknown>;
  sample?: Record<string, unknown>;
  now?: Date;
}): Promise<DryRunResult> {
  const { data: wf } = await db()
    .from("workflows")
    .select("trigger_type, owner_agent_id")
    .eq("id", input.workflowId)
    .eq("workspace_id", input.workspaceId)
    .single();
  const runId = await createRun({
    workspaceId: input.workspaceId,
    workflowId: input.workflowId,
    agentId: wf?.owner_agent_id ?? null,
    triggerType: wf?.trigger_type ?? "manual",
    payload: input.payload,
    dryRun: true,
    sample: input.sample,
  });
  await advanceRun(runId!, { now: input.now });
  const [{ data: run }, { data: steps }] = await Promise.all([
    db().from("workflow_runs").select("status, error, context").eq("id", runId!).single(),
    db().from("workflow_run_steps").select("node_id, node_type, status, output, error, input, started_at").eq("run_id", runId!).order("started_at"),
  ]);
  return {
    runId: runId!,
    status: run?.status ?? "failed",
    error: run?.error ?? null,
    steps: (steps ?? []).map((s) => ({
      node_id: s.node_id,
      node_type: s.node_type,
      status: s.status,
      output: s.output,
      error: s.error,
      label: (s.input as { label?: string } | null)?.label ?? s.node_id,
    })),
    drafts: (run?.context as unknown as RunContextState | null)?.drafts ?? [],
  };
}
