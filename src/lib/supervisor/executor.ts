import "server-only";
import { addressFor, getAdapter } from "@/lib/channels";
import { term } from "@/lib/tenant/terminology";
import type { Json } from "@/types/database";
import type { ExecResult } from "./guard";
import { channelConfig, contactName, db, ensureThread, loadAgentByKey, loadWorkspace, logDecision, notify, preview, type FullWorkspace } from "./store";
import type { Channel, GuardContext, GuardedAction, SendMessageAction } from "./types";

/** Workflow / calendar side effects, loaded lazily to keep the guardrail free of import cycles. */
const hooks = () => import("@/lib/workflows/hooks");

/**
 * Deliver a message through the channel adapter and record it. Used by guarded sends (step 7) and
 * by people sending from the inbox. Never call this for an agent without going through the guard.
 */
export async function deliverMessage(input: {
  ws: FullWorkspace;
  contactId: string;
  channel: Channel;
  body: string;
  subject?: string;
  threadId?: string;
  messageId?: string;
  agentId?: string | null;
  userId?: string | null;
  /** Counts toward the max-unanswered rule (agent / automation sends). */
  countUnanswered: boolean;
  textBackCallId?: string;
  internalNote?: boolean;
}): Promise<{ ok: true; messageId: string; threadId: string; providerMessageId: string | null } | { ok: false; error: string; messageId?: string }> {
  const { ws } = input;
  const { data: contact } = await db().from("contacts").select("id, full_name, phone, email").eq("workspace_id", ws.id).eq("id", input.contactId).maybeSingle();
  if (!contact) return { ok: false, error: "Contact not found" };

  const threadId = input.threadId ?? (await ensureThread(ws.id, contact.id, input.channel, { agentId: input.agentId }));
  const channel: Channel = input.internalNote ? "internal" : input.channel;

  let messageId = input.messageId;
  if (messageId) {
    await db().from("messages").update({ body: input.body, status: "queued", scheduled_for: null, error: null }).eq("workspace_id", ws.id).eq("id", messageId);
  } else {
    const { data, error } = await db()
      .from("messages")
      .insert({
        workspace_id: ws.id,
        thread_id: threadId,
        contact_id: contact.id,
        direction: "outbound",
        channel,
        status: "queued",
        body: input.body,
        sent_by_agent_id: input.agentId ?? null,
        sent_by_user_id: input.userId ?? null,
      })
      .select("id")
      .single();
    if (error) return { ok: false, error: `Could not save message: ${error.message}` };
    messageId = data.id;
  }

  // Internal notes never leave the app.
  if (channel === "internal") {
    const now = new Date().toISOString();
    await db().from("messages").update({ status: "sent", sent_at: now }).eq("id", messageId);
    return { ok: true, messageId, threadId, providerMessageId: null };
  }

  const to = addressFor(channel, contact);
  if (!to) {
    await db().from("messages").update({ status: "failed", error: "No address for this channel" }).eq("id", messageId);
    return { ok: false, error: `No ${channel === "email" ? "email address" : "phone number"} for ${contact.full_name ?? "this contact"}`, messageId };
  }

  try {
    const sent = await getAdapter(channel, channelConfig(ws)).send({ workspaceId: ws.id, to, body: input.body, subject: input.subject, messageId });
    const now = new Date().toISOString();
    await db().from("messages").update({ status: "sent", provider_message_id: sent.providerMessageId, sent_at: now, error: null }).eq("id", messageId);
    await db().rpc("record_outbound", { p_thread: threadId, p_preview: preview(input.body), p_count: input.countUnanswered });
    await db().from("contacts").update({ last_outbound_at: now, last_activity_at: now }).eq("id", contact.id);
    if (input.textBackCallId) await db().from("call_logs").update({ text_back_sent_at: now }).eq("workspace_id", ws.id).eq("id", input.textBackCallId);
    return { ok: true, messageId, threadId, providerMessageId: sent.providerMessageId };
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    await db().from("messages").update({ status: "failed", error }).eq("id", messageId);
    return { ok: false, error, messageId };
  }
}

async function setStage(ws: FullWorkspace, enquiryId: string, stageKey: string) {
  const { data: stage } = await db().from("pipeline_stages").select("id, label, is_won, is_lost").eq("workspace_id", ws.id).eq("key", stageKey).maybeSingle();
  if (!stage) throw new Error(`Unknown stage "${stageKey}"`);
  const now = new Date().toISOString();
  const { error } = await db()
    .from("enquiries")
    .update({ stage_id: stage.id, won_at: stage.is_won ? now : null, lost_at: stage.is_lost ? now : null })
    .eq("workspace_id", ws.id)
    .eq("id", enquiryId);
  if (error) throw new Error(error.message);
  await db().from("threads").update({ status_label: stage.label }).eq("workspace_id", ws.id).eq("enquiry_id", enquiryId);
  return stage;
}

async function sendMessage(action: SendMessageAction, ctx: GuardContext, ws: FullWorkspace): Promise<ExecResult> {
  const r = await deliverMessage({
    ws,
    contactId: action.contactId,
    channel: action.channel,
    body: action.body,
    subject: action.subject,
    threadId: action.threadId,
    messageId: action.messageId,
    agentId: ctx.agentId ?? null,
    countUnanswered: true,
    textBackCallId: action.metadata?.text_back_call_id,
  });
  return r.ok ? { ok: true, result: { messageId: r.messageId, threadId: r.threadId, providerMessageId: r.providerMessageId } } : { ok: false, error: r.error };
}

/** Step 7: perform an action that passed the guard. */
export async function executeAction(action: GuardedAction, ctx: GuardContext): Promise<ExecResult> {
  const ws = await loadWorkspace(ctx.workspaceId);
  if (!ws) return { ok: false, error: "Workspace not found" };
  const wsId = ws.id;
  try {
    switch (action.type) {
      case "send_message":
        return await sendMessage(action, ctx, ws);

      case "book_appointment": {
        const name = await contactName(wsId, action.contactId);
        const { data, error } = await db()
          .from("appointments")
          .insert({
            workspace_id: wsId,
            contact_id: action.contactId,
            enquiry_id: action.enquiryId ?? null,
            kind: action.kind || "site_visit",
            title: action.title ?? `${term(ws.terminology, "site_visit")} · ${name}`,
            starts_at: action.startsAt,
            ends_at: action.endsAt,
            assigned_user_id: action.assigneeUserId ?? null,
            booked_by_agent_id: ctx.agentId ?? null,
          })
          .select("id")
          .single();
        if (error) throw new Error(error.message);
        if (action.enquiryId) await setStage(ws, action.enquiryId, "site_visit_booked").catch(() => undefined);
        await hooks().then((h) => h.appointmentChanged(ws, data.id));
        return { ok: true, result: { appointmentId: data.id } };
      }

      case "reschedule_appointment": {
        const { data: appt } = await db()
          .from("appointments")
          .select("starts_at, ends_at")
          .eq("workspace_id", wsId)
          .eq("id", action.appointmentId)
          .maybeSingle();
        if (!appt) throw new Error("Appointment not found");
        const duration = new Date(appt.ends_at).getTime() - new Date(appt.starts_at).getTime();
        const starts = new Date(action.newStartsAt);
        const { error } = await db()
          .from("appointments")
          .update({ starts_at: starts.toISOString(), ends_at: new Date(starts.getTime() + duration).toISOString(), status: "rescheduled" })
          .eq("workspace_id", wsId)
          .eq("id", action.appointmentId);
        if (error) throw new Error(error.message);
        await hooks().then((h) => h.appointmentChanged(ws, action.appointmentId));
        return { ok: true, result: { appointmentId: action.appointmentId } };
      }

      case "apply_late_fee": {
        const { data: inv } = await db()
          .from("invoices")
          .select("amount_cents, late_fee_cents")
          .eq("workspace_id", wsId)
          .eq("id", action.invoiceId)
          .maybeSingle();
        if (!inv) throw new Error("Invoice not found");
        const fee = Math.round((Number(inv.amount_cents) * action.feePct) / 100);
        const { error } = await db()
          .from("invoices")
          .update({ late_fee_cents: Number(inv.late_fee_cents) + fee })
          .eq("workspace_id", wsId)
          .eq("id", action.invoiceId);
        if (error) throw new Error(error.message);
        return { ok: true, result: { invoiceId: action.invoiceId, feeCents: fee } };
      }

      case "apply_discount": {
        const { data: q } = await db().from("quotes").select("subtotal_cents, tax_cents").eq("workspace_id", wsId).eq("id", action.quoteId).maybeSingle();
        if (!q) throw new Error("Quote not found");
        const discount = Math.round((Number(q.subtotal_cents) * action.discountPct) / 100);
        const { error } = await db()
          .from("quotes")
          .update({ discount_cents: discount, total_cents: Number(q.subtotal_cents) - discount + Number(q.tax_cents) })
          .eq("workspace_id", wsId)
          .eq("id", action.quoteId);
        if (error) throw new Error(error.message);
        return { ok: true, result: { quoteId: action.quoteId, discountCents: discount } };
      }

      case "send_quote": {
        const { error } = await db()
          .from("quotes")
          .update({ status: "sent", sent_at: new Date().toISOString() })
          .eq("workspace_id", wsId)
          .eq("id", action.quoteId);
        if (error) throw new Error(error.message);
        await hooks().then((h) => h.quoteSent(wsId, action.quoteId));
        return { ok: true, result: { quoteId: action.quoteId } };
      }

      case "purchase_order": {
        const { error } = await db()
          .from("supplier_quotes")
          .update({ ordered_at: new Date().toISOString() })
          .eq("workspace_id", wsId)
          .eq("id", action.supplierQuoteId);
        if (error) throw new Error(error.message);
        return { ok: true, result: { supplierQuoteId: action.supplierQuoteId } };
      }

      case "update_stage": {
        const stage = await setStage(ws, action.enquiryId, action.stageKey);
        return { ok: true, result: { stage: stage.label } };
      }

      case "create_task": {
        const { data, error } = await db()
          .from("tasks")
          .insert({
            workspace_id: wsId,
            title: action.title,
            description: action.description ?? null,
            priority: action.priority ?? "normal",
            due_at: action.dueAt ?? null,
            assigned_user_id: action.assignedUserId ?? null,
            created_by_agent_id: ctx.agentId ?? null,
            contact_id: action.contactId ?? null,
            enquiry_id: action.enquiryId ?? null,
            job_id: action.jobId ?? null,
          })
          .select("id")
          .single();
        if (error) throw new Error(error.message);
        return { ok: true, result: { taskId: data.id } };
      }

      case "update_qualification": {
        const { data: enq } = await db()
          .from("enquiries")
          .select("qualification, contact_id")
          .eq("workspace_id", wsId)
          .eq("id", action.enquiryId)
          .maybeSingle();
        if (!enq) throw new Error("Enquiry not found");
        const qualification = { ...((enq.qualification as Record<string, unknown>) ?? {}), ...action.answers };
        const patch: { qualification: NonNullable<Json>; division_key?: string } = { qualification: qualification as NonNullable<Json> };
        if (action.divisionKey && ws.divisions.some((d) => d.key === action.divisionKey)) patch.division_key = action.divisionKey;
        await db().from("enquiries").update(patch).eq("workspace_id", wsId).eq("id", action.enquiryId);
        const { data: c } = await db().from("contacts").select("custom, zip, full_name").eq("id", enq.contact_id).maybeSingle();
        // Internal bookkeeping keys (e.g. _pending) stay on the enquiry only.
        const visible = Object.fromEntries(Object.entries(action.answers).filter(([k]) => !k.startsWith("_")));
        const zip = typeof visible.zip === "string" ? visible.zip.trim().slice(0, 10) : undefined;
        const name = typeof visible.name === "string" ? visible.name.trim().slice(0, 120) : undefined;
        await db()
          .from("contacts")
          .update({
            custom: { ...((c?.custom as Record<string, unknown>) ?? {}), ...visible } as NonNullable<Json>,
            ...(zip && !c?.zip ? { zip } : {}),
            ...(name && !c?.full_name ? { full_name: name } : {}),
          })
          .eq("id", enq.contact_id);
        await db()
          .from("threads")
          .update({ status_label: "Qualifying" })
          .eq("workspace_id", wsId)
          .eq("enquiry_id", action.enquiryId)
          .eq("status_label", "New lead");
        return { ok: true, result: { saved: Object.keys(action.answers) } };
      }

      case "qualify_lead": {
        await db()
          .from("enquiries")
          .update({ qualified: action.qualified, qualification_score: Math.max(0, Math.min(100, Math.round(action.score))) })
          .eq("workspace_id", wsId)
          .eq("id", action.enquiryId);
        if (action.qualified) await setStage(ws, action.enquiryId, "qualified").catch(() => undefined);
        await hooks().then((h) => h.leadQualified(wsId, action.enquiryId));
        return { ok: true, result: { qualified: action.qualified } };
      }

      case "handoff_to_human": {
        let contactId = action.contactId;
        if (action.threadId) {
          const { data: t } = await db()
            .from("threads")
            .update({ ai_enabled: false, needs_human: true, status_label: "Needs you" })
            .eq("workspace_id", wsId)
            .eq("id", action.threadId)
            .select("contact_id")
            .maybeSingle();
          contactId ??= t?.contact_id;
        }
        const name = await contactName(wsId, contactId);
        const { data: task } = await db()
          .from("tasks")
          .insert({
            workspace_id: wsId,
            title: `Reply to ${name}`,
            description: action.reason,
            priority: action.urgency === "high" ? "urgent" : action.urgency === "low" ? "low" : "high",
            created_by_agent_id: ctx.agentId ?? null,
            contact_id: contactId ?? null,
          })
          .select("id")
          .single();
        await notify(wsId, `${name} needs a person`, action.reason, action.threadId ? `/enquiries?t=${action.threadId}` : undefined);
        await logDecision({
          workspaceId: wsId,
          agentId: ctx.agentId,
          kind: "handed_off",
          title: `Handed ${name} to ${ws.owner_display_name ?? "the team"}`,
          detail: action.reason,
        });
        return { ok: true, result: { taskId: task?.id } };
      }

      case "handoff_to_agent": {
        const target = await loadAgentByKey(wsId, action.agentKey);
        if (!target) throw new Error(`No ${action.agentKey} agent`);
        if (action.threadId) await db().from("threads").update({ assigned_agent_id: target.id }).eq("workspace_id", wsId).eq("id", action.threadId);
        await db().from("enquiries").update({ assigned_agent_id: target.id }).eq("workspace_id", wsId).eq("contact_id", action.contactId);
        const name = await contactName(wsId, action.contactId);
        await logDecision({ workspaceId: wsId, agentId: target.id, kind: "routed", title: `Gave ${target.name} ${name}`, detail: action.reason });
        if (action.agentKey === "nurture") await hooks().then((h) => h.nurtureStarted(wsId, action.contactId, action.threadId));
        return { ok: true, result: { agentId: target.id } };
      }

      case "stop_sequence": {
        const name = await contactName(wsId, action.contactId);
        await hooks().then((h) => h.stopSequence(wsId, action.contactId, action.sequenceKey));
        await logDecision({
          workspaceId: wsId,
          agentId: ctx.agentId,
          kind: "stopped_sequence",
          title: "Stopped a sequence early",
          detail: `${name} · ${action.reason}`,
        });
        return { ok: true, result: { stopped: action.sequenceKey } };
      }

      case "request_approval":
        // Only reached after the owner approved: run the action they approved.
        return await executeAction(action.action, ctx);

      case "continue_workflow":
        // The workflow resumes on its own once the approval is decided.
        return { ok: true, result: { runId: action.runId } };
    }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}
