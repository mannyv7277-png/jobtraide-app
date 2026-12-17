import "server-only";
import type { Json } from "@/types/database";
import { executeGuardedAction } from "./index";
import { db, logActivity, logDecision, notify } from "./store";
import type { ApprovalPayload, GuardResult } from "./types";

export type Decision = "approve" | "decline";

export interface DecideInput {
  workspaceId: string;
  approvalId: string;
  userId: string | null;
  decision: Decision;
  editedBody?: string;
  note?: string;
}

export type DecideResult =
  { ok: true; status: "approved"; execution: GuardResult | null } | { ok: true; status: "declined" } | { ok: false; error: string; status?: string };

/**
 * Spec 13.4. Approving flips pending → approved atomically (`where status = 'pending'`), so two clicks
 * or two tabs can never both win. Execution itself claims the approval again (executed_at) inside the
 * guard, so a retried job can't run it twice either.
 */
export async function decideApproval(
  input: DecideInput,
): Promise<{ ok: true; status: "approved" | "declined" } | { ok: false; error: string; status?: string }> {
  const now = new Date().toISOString();
  const status = input.decision === "approve" ? "approved" : "declined";
  const { data, error } = await db()
    .from("approvals")
    .update({ status, decided_by_user_id: input.userId, decided_at: now, decision_note: input.note ?? null })
    .eq("workspace_id", input.workspaceId)
    .eq("id", input.approvalId)
    .eq("status", "pending")
    .select("id, title, action_payload, requested_by_agent_id, contact_id")
    .maybeSingle();
  if (error) return { ok: false, error: error.message };
  if (!data) {
    const { data: cur } = await db().from("approvals").select("status").eq("workspace_id", input.workspaceId).eq("id", input.approvalId).maybeSingle();
    return { ok: false, error: cur ? `This was already ${cur.status}` : "Approval not found", status: cur?.status };
  }

  const payload = data.action_payload as unknown as ApprovalPayload;

  if (input.decision === "approve" && input.editedBody?.trim()) {
    // The owner edited the draft: send exactly what they approved.
    const body = input.editedBody.trim();
    if (payload.action.type === "send_message") payload.action = { ...payload.action, body };
    else if (payload.follow_up_message) payload.follow_up_message = { ...payload.follow_up_message, body };
    await db()
      .from("approvals")
      .update({ action_payload: payload as unknown as NonNullable<Json>, draft_body: body })
      .eq("id", input.approvalId);
  }

  if (input.decision === "decline") {
    await db()
      .from("messages")
      .update({ status: "cancelled" })
      .eq("workspace_id", input.workspaceId)
      .eq("approval_id", input.approvalId)
      .in("status", ["pending_approval", "queued"]);
    if (data.requested_by_agent_id) await db().from("agents").update({ status: "working" }).eq("id", data.requested_by_agent_id).eq("status", "needs_you");
  }

  await logActivity({
    workspaceId: input.workspaceId,
    actorType: "user",
    userId: input.userId,
    action: `approval.${status}`,
    summary: `${status === "approved" ? "Approved" : "Declined"}: ${data.title}`,
    entityType: "approval",
    entityId: input.approvalId,
  });
  await logDecision({
    workspaceId: input.workspaceId,
    agentId: data.requested_by_agent_id,
    kind: status === "approved" ? "approved" : "declined",
    title: `${status === "approved" ? "You approved" : "You declined"}: ${data.title}`,
    entityType: "approval",
    entityId: input.approvalId,
  });
  return { ok: true, status };
}

/**
 * Run an approved approval's stored payload exactly once, then its optional follow-up message.
 * Called by the approval/decided job (or inline when Inngest isn't configured).
 */
export async function executeApproval(workspaceId: string, approvalId: string): Promise<GuardResult | null> {
  const { data: a } = await db()
    .from("approvals")
    .select("status, executed_at, action_payload, requested_by_agent_id, workflow_run_id, title")
    .eq("workspace_id", workspaceId)
    .eq("id", approvalId)
    .maybeSingle();
  if (!a || a.status !== "approved" || a.executed_at) return null;
  const payload = a.action_payload as unknown as ApprovalPayload;
  const ctx = {
    workspaceId,
    agentId: a.requested_by_agent_id ?? undefined,
    runId: a.workflow_run_id ?? undefined,
    bypassApprovalId: approvalId,
    source: "agent" as const,
  };

  const result = await executeGuardedAction(payload.action, ctx);
  if (result.outcome === "executed") {
    if (payload.follow_up_message) {
      const f = payload.follow_up_message;
      await executeGuardedAction(
        { type: "send_message", channel: f.channel, contactId: f.contactId, threadId: f.threadId, body: f.body },
        { ...ctx, approvedFollowUp: true },
      );
    }
    await db().from("approvals").update({ execution_error: null }).eq("id", approvalId);
    if (a.requested_by_agent_id) await db().from("agents").update({ status: "working" }).eq("id", a.requested_by_agent_id).eq("status", "needs_you");
  } else if (result.outcome === "blocked" || result.outcome === "failed") {
    const why = result.outcome === "blocked" ? result.reason : result.error;
    await db().from("approvals").update({ execution_error: why }).eq("id", approvalId);
    await notify(workspaceId, `Couldn't finish: ${a.title}`, why, "/supervisor");
  }
  return result;
}

/** Daily job: pending approvals past expires_at become expired; their held messages are cancelled. */
export async function expireApprovals(now = new Date()): Promise<number> {
  const { data } = await db()
    .from("approvals")
    .update({ status: "expired" })
    .eq("status", "pending")
    .lt("expires_at", now.toISOString())
    .select("id, workspace_id");
  for (const a of data ?? []) {
    await db()
      .from("messages")
      .update({ status: "cancelled", error: "Approval expired" })
      .eq("workspace_id", a.workspace_id)
      .eq("approval_id", a.id)
      .eq("status", "pending_approval");
  }
  return data?.length ?? 0;
}
