import "server-only";
import { emit } from "@/inngest/emit";
import type { Json } from "@/types/database";
import { parseRules } from "./rules";
import { describeApproval } from "./describe";
import { executeAction } from "./executor";
import type { GuardDeps } from "./guard";
import {
  agentName,
  contactName,
  db,
  ensureThread,
  findThread,
  loadAgent,
  loadContact,
  loadThread,
  loadWorkspace,
  logActivity,
  logDecision,
  notify,
  preview,
  type FullWorkspace,
} from "./store";
import type { ApprovalPayload, GuardContext, GuardedAction } from "./types";

const APPROVAL_TTL_DAYS = 7;

const ACTION_VERB: Record<GuardedAction["type"], string> = {
  send_message: "message.sent",
  book_appointment: "appointment.booked",
  reschedule_appointment: "appointment.rescheduled",
  apply_late_fee: "invoice.late_fee_applied",
  apply_discount: "quote.discount_applied",
  send_quote: "quote.sent",
  purchase_order: "supplier_quote.ordered",
  update_stage: "enquiry.stage_changed",
  create_task: "task.created",
  update_qualification: "enquiry.qualification_saved",
  qualify_lead: "enquiry.qualified",
  handoff_to_human: "thread.handed_off",
  handoff_to_agent: "thread.routed",
  stop_sequence: "sequence.stopped",
  request_approval: "approval.executed",
  continue_workflow: "workflow.approved",
};

/** Store the guard inputs on a held message so a later run can send exactly this. */
function guardMeta(action: GuardedAction, ctx: GuardContext) {
  return {
    guard: {
      action,
      ctx: { workspaceId: ctx.workspaceId, agentId: ctx.agentId, runId: ctx.runId, bypassApprovalId: ctx.bypassApprovalId, source: ctx.source },
    },
  } as unknown as NonNullable<Json>;
}

async function heldMessage(
  action: Extract<GuardedAction, { type: "send_message" }>,
  ctx: GuardContext,
  status: "queued" | "pending_approval",
  extra: Record<string, unknown>,
) {
  const threadId = action.threadId ?? (await ensureThread(ctx.workspaceId, action.contactId, action.channel, { agentId: ctx.agentId }));
  if (action.messageId) {
    await db()
      .from("messages")
      .update({ status, body: action.body, ...extra })
      .eq("workspace_id", ctx.workspaceId)
      .eq("id", action.messageId);
    return { messageId: action.messageId, threadId };
  }
  const { data, error } = await db()
    .from("messages")
    .insert({
      workspace_id: ctx.workspaceId,
      thread_id: threadId,
      contact_id: action.contactId,
      direction: "outbound",
      channel: action.channel,
      status,
      body: action.body,
      sent_by_agent_id: ctx.agentId ?? null,
      ...extra,
    })
    .select("id")
    .single();
  if (error) throw new Error(`Could not hold message: ${error.message}`);
  return { messageId: data.id, threadId };
}

function summarize(action: GuardedAction): string {
  switch (action.type) {
    case "send_message":
      return preview(action.body, 80);
    case "update_stage":
      return `stage → ${action.stageKey}`;
    case "create_task":
      return action.title;
    default:
      return action.type.replace(/_/g, " ");
  }
}

export function supabaseGuardDeps(): GuardDeps {
  const wsCache = new Map<string, FullWorkspace | null>();
  const ws = async (id: string) => {
    if (!wsCache.has(id)) wsCache.set(id, await loadWorkspace(id));
    return wsCache.get(id)!;
  };

  return {
    loadWorkspace: ws,
    async loadRules(w) {
      const { data } = await db().from("supervisor_rules").select("key, enabled, config").eq("workspace_id", w.id);
      return parseRules(data ?? [], w.quiet_hours);
    },
    loadAgent,
    loadThread,
    findThread,
    loadContact,
    async loadMessageStatus(workspaceId, messageId) {
      const { data } = await db().from("messages").select("status").eq("workspace_id", workspaceId).eq("id", messageId).maybeSingle();
      return data?.status ?? null;
    },
    async loadApproval(workspaceId, approvalId) {
      const { data } = await db().from("approvals").select("status, executed_at").eq("workspace_id", workspaceId).eq("id", approvalId).maybeSingle();
      return data;
    },
    async agentRunStats(workspaceId, agentId, sinceIso) {
      const base = () =>
        db()
          .from("workflow_runs")
          .select("id", { count: "exact", head: true })
          .eq("workspace_id", workspaceId)
          .eq("agent_id", agentId)
          .gte("started_at", sinceIso);
      const [{ count: total }, { count: failed }] = await Promise.all([base().neq("status", "running"), base().eq("status", "failed")]);
      return { total: total ?? 0, failed: failed ?? 0 };
    },
    async claimApproval(workspaceId, approvalId) {
      const { data } = await db()
        .from("approvals")
        .update({ executed_at: new Date().toISOString() })
        .eq("workspace_id", workspaceId)
        .eq("id", approvalId)
        .eq("status", "approved")
        .is("executed_at", null)
        .select("id");
      return (data?.length ?? 0) > 0;
    },

    async recordBlocked(action, ctx, reason, rule) {
      if (action.type === "send_message" && action.messageId) {
        await db().from("messages").update({ status: "cancelled", error: reason }).eq("workspace_id", ctx.workspaceId).eq("id", action.messageId);
      }
      const who = await agentName(ctx.workspaceId, ctx.agentId);
      await logDecision({
        workspaceId: ctx.workspaceId,
        agentId: ctx.agentId,
        kind: "blocked",
        title: `Stopped ${who}: ${summarize(action)}`,
        detail: `${reason} (${rule})`,
      });
    },

    async flagUnansweredThread(action, ctx, thread, reason) {
      await db()
        .from("threads")
        .update({ ai_enabled: false, needs_human: true, status_label: "Needs you" })
        .eq("workspace_id", ctx.workspaceId)
        .eq("id", thread.id);
      const name = await contactName(ctx.workspaceId, thread.contact_id);
      const title = "Lead not responding — try a call";
      const { data: open } = await db()
        .from("tasks")
        .select("id")
        .eq("workspace_id", ctx.workspaceId)
        .eq("contact_id", thread.contact_id)
        .eq("title", title)
        .in("status", ["open", "in_progress"])
        .limit(1);
      if (!open?.length) {
        await db()
          .from("tasks")
          .insert({
            workspace_id: ctx.workspaceId,
            title,
            description: `${name}: ${reason}.`,
            priority: "high",
            contact_id: thread.contact_id,
            created_by_agent_id: ctx.agentId ?? null,
          });
      }
      await notify(ctx.workspaceId, `${name} isn't replying`, "The AI stopped messaging and flagged it for a call.", `/enquiries?t=${thread.id}`);
      await logDecision({
        workspaceId: ctx.workspaceId,
        agentId: ctx.agentId,
        kind: "flagged",
        title: `Paused the AI for ${name}`,
        detail: reason,
        entityType: "thread",
        entityId: thread.id,
      });
    },

    async queueMessage(action, ctx, sendAt) {
      if (action.type !== "send_message") return undefined;
      const { messageId, threadId } = await heldMessage(action, ctx, "queued", { scheduled_for: sendAt.toISOString() });
      const queued = { ...action, messageId, threadId };
      await db()
        .from("messages")
        .update({ provider_meta: guardMeta(queued, ctx) })
        .eq("id", messageId);
      const who = await agentName(ctx.workspaceId, ctx.agentId);
      await logActivity({
        workspaceId: ctx.workspaceId,
        actorType: ctx.agentId ? "agent" : "system",
        agentId: ctx.agentId,
        action: "message.queued_quiet_hours",
        summary: `${who} queued a message for the morning (quiet hours)`,
        entityType: "message",
        entityId: messageId,
      });
      await emit("message/queued", { workspaceId: ctx.workspaceId, messageId, sendAt: sendAt.toISOString() });
      return messageId;
    },

    async createApproval(action, ctx, info) {
      const w = (await ws(ctx.workspaceId))!;
      const inner = action.type === "request_approval" ? action.action : action;
      const copy = await describeApproval(action, w, info.reason);
      const payload: ApprovalPayload = {
        action: inner,
        follow_up_message: action.type === "request_approval" ? (action.followUpMessage ?? null) : null,
      };
      const kind = action.type === "request_approval" ? action.kind : info.kind;
      const { data, error } = await db()
        .from("approvals")
        .insert({
          workspace_id: ctx.workspaceId,
          kind,
          title: copy.title,
          summary: copy.summary,
          requested_by_agent_id: ctx.agentId ?? null,
          rule_key: info.rule,
          contact_id: copy.links.contact_id ?? null,
          thread_id: copy.links.thread_id ?? null,
          enquiry_id: copy.links.enquiry_id ?? null,
          job_id: copy.links.job_id ?? null,
          quote_id: copy.links.quote_id ?? null,
          invoice_id: copy.links.invoice_id ?? null,
          workflow_run_id: ctx.runId ?? null,
          action_payload: payload as unknown as NonNullable<Json>,
          draft_body: copy.draftBody ?? payload.follow_up_message?.body ?? null,
          expires_at: new Date(Date.now() + APPROVAL_TTL_DAYS * 86_400_000).toISOString(),
        })
        .select("id")
        .single();
      if (error) throw new Error(`Could not create approval: ${error.message}`);
      const approvalId = data.id;

      // A held message shows in the inbox as a dashed "Waiting for your OK" draft.
      if (inner.type === "send_message") {
        const { messageId, threadId } = await heldMessage(inner, ctx, "pending_approval", { approval_id: approvalId });
        const held = { ...inner, messageId, threadId };
        await db()
          .from("approvals")
          .update({ action_payload: { ...payload, action: held } as unknown as NonNullable<Json>, thread_id: threadId })
          .eq("id", approvalId);
      }

      const who = await agentName(ctx.workspaceId, ctx.agentId);
      await logDecision({
        workspaceId: ctx.workspaceId,
        agentId: ctx.agentId,
        kind: "approval_created",
        title: `${who} asked for your OK`,
        detail: copy.title,
        entityType: "approval",
        entityId: approvalId,
      });
      await notify(ctx.workspaceId, copy.title, copy.summary, "/supervisor");
      if (ctx.agentId) await db().from("agents").update({ status: "needs_you" }).eq("id", ctx.agentId);
      return approvalId;
    },

    async warnBreaker(ctx, agent, ratePct) {
      await db().from("agents").update({ breaker_warned_at: new Date().toISOString() }).eq("id", agent.id);
      await notify(ctx.workspaceId, `${agent.name} is making errors`, `${ratePct}% of its runs failed. It will pause if this continues.`, "/supervisor");
      await logDecision({
        workspaceId: ctx.workspaceId,
        agentId: agent.id,
        kind: "flagged",
        title: `${agent.name} errors passed the limit`,
        detail: `${ratePct}% of runs failed · first warning`,
      });
    },

    async pauseAgentForBreaker(ctx, agent, ratePct) {
      await db().from("agents").update({ paused_at: new Date().toISOString(), paused_reason: "circuit_breaker", status: "paused" }).eq("id", agent.id);
      await notify(ctx.workspaceId, `${agent.name} was paused`, `Errors stayed above the limit (${ratePct}%).`, "/supervisor");
      await logDecision({
        workspaceId: ctx.workspaceId,
        agentId: agent.id,
        kind: "paused_agent",
        title: `Paused ${agent.name}`,
        detail: `Errors at ${ratePct}% after a warning`,
      });
    },

    execute: executeAction,

    async logExecution(action, ctx, result) {
      const who = await agentName(ctx.workspaceId, ctx.agentId);
      const r = result.ok ? (result.result as Record<string, unknown> | null) : null;
      const entityId = (r?.messageId ?? r?.appointmentId ?? r?.taskId ?? r?.quoteId ?? r?.invoiceId ?? null) as string | null;
      await logActivity({
        workspaceId: ctx.workspaceId,
        actorType: ctx.agentId ? "agent" : "system",
        agentId: ctx.agentId,
        action: result.ok ? ACTION_VERB[action.type] : `${ACTION_VERB[action.type]}.failed`,
        summary: result.ok ? `${who}: ${summarize(action)}` : `${who} failed: ${summarize(action)} · ${result.error}`,
        entityType: action.type,
        entityId,
        metadata: { approval_id: ctx.bypassApprovalId ?? null, run_id: ctx.runId ?? null },
      });
    },
  };
}
