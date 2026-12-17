/**
 * Phase 2 acceptance criteria (spec 22), end to end against a real Supabase database in mock mode:
 * guardrail order, approvals executing once, missed-call text-back, takeover. Skipped without
 * NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { respondToThread } from "@/lib/agents/respond";
import { runAgentTurn } from "@/lib/agents/runtime";
import { clearMockOutbox, mockOutbox } from "@/lib/channels/mock";
import { recordMissedCall, textBackMissedCall } from "@/lib/inbound/missed-call";
import { recordInbound } from "@/lib/inbound/record";
import { executeGuardedAction } from "@/lib/supervisor";
import { decideApproval, executeApproval } from "@/lib/supervisor/approvals";
import { sendQueuedMessage } from "@/lib/supervisor/queue";
import { ensureThread, setDb } from "@/lib/supervisor/store";
import { admin, createTestWorkspace, deleteTestWorkspace, hasSupabase, makeContact, setMode, setRule } from "./helpers";

process.env.INTEGRATIONS_MODE = "mock";
delete process.env.ANTHROPIC_API_KEY;
delete process.env.INNGEST_EVENT_KEY;
delete process.env.INNGEST_DEV;

describe.skipIf(!hasSupabase)("Phase 2 acceptance", () => {
  let ws: Awaited<ReturnType<typeof createTestWorkspace>>;
  const db = hasSupabase ? admin() : (null as never);

  beforeAll(async () => {
    setDb(db);
    ws = await createTestWorkspace();
  });
  afterAll(async () => {
    if (ws) await deleteTestWorkspace(ws.id);
  });
  beforeEach(async () => {
    clearMockOutbox();
    await setMode(ws.id, "autopilot");
    await setRule(ws.id, "quiet_hours", false);
    await setRule(ws.id, "max_unanswered", true, { max: 3 });
  });

  it("missed call (mock) creates a contact, texts back, and starts qualification", async () => {
    const caller = `+1415${String(Date.now()).slice(-7)}`;
    const data = await recordMissedCall({ workspaceId: ws.id, from: caller, to: ws.number, callSid: `CA${Date.now()}`, status: "no-answer" });
    expect(data.contactCreated).toBe(true);
    const { data: contact } = await db.from("contacts").select("phone, source").eq("id", data.contactId).single();
    expect(contact).toMatchObject({ phone: caller, source: "missed_call" });

    const result = await textBackMissedCall(data);
    expect(result).toMatchObject({ outcome: "executed" });
    const { data: msgs } = await db.from("messages").select("status, provider_message_id, sent_by_agent_id, body").eq("thread_id", data.threadId);
    expect(msgs).toHaveLength(1);
    expect(msgs![0]!.status).toBe("sent");
    expect(msgs![0]!.provider_message_id).toMatch(/^mock_/);
    expect(msgs![0]!.sent_by_agent_id).toBe(ws.agentId("lead_responder"));
    expect(msgs![0]!.body).toContain("Integration Test Co");
    const { data: call } = await db.from("call_logs").select("missed, text_back_sent_at").eq("id", data.callLogId).single();
    expect(call!.missed).toBe(true);
    expect(call!.text_back_sent_at).not.toBeNull();
    expect(mockOutbox().some((m) => m.to === caller)).toBe(true);

    // A second run of the job never texts twice.
    expect(await textBackMissedCall(data)).toMatchObject({ skipped: "already texted back" });

    // They reply; the Lead Responder asks the first qualification question.
    const inbound = await recordInbound({
      workspaceId: ws.id,
      contactId: data.contactId,
      channel: "sms",
      body: "Hi, I need a kitchen remodel",
      enquiryId: data.enquiryId,
    });
    const turn = await respondToThread({ workspaceId: ws.id, threadId: inbound.threadId, trigger: { type: "message/inbound", payload: {} } });
    expect(turn?.engine).toBe("mock");
    expect(turn?.outcomes.find((o) => o.action.type === "send_message")?.result.outcome).toBe("executed");
    const { data: enq } = await db.from("enquiries").select("qualification").eq("id", data.enquiryId!).single();
    expect((enq!.qualification as Record<string, unknown>)._pending).toBe("name");
    const { data: thread } = await db.from("threads").select("unanswered_outbound_count").eq("id", inbound.threadId).single();
    expect(thread!.unanswered_outbound_count).toBe(1);
  });

  it("ask before sending: AI outbound becomes a Needs your OK card; approving sends it exactly once", async () => {
    await setMode(ws.id, "ask_before_sending");
    const contact = await makeContact(ws.id);
    const result = await executeGuardedAction(
      { type: "send_message", channel: "sms", contactId: contact.id, body: "Hi Casey, what's the ZIP code of the property?" },
      { workspaceId: ws.id, agentId: ws.agentId("lead_responder") },
    );
    expect(result.outcome).toBe("needs_approval");
    const approvalId = (result as { approvalId: string }).approvalId;
    const { data: approval } = await db.from("approvals").select("status, kind, draft_body, thread_id").eq("id", approvalId).single();
    expect(approval).toMatchObject({ status: "pending", kind: "send_message", draft_body: "Hi Casey, what's the ZIP code of the property?" });
    const { data: held } = await db.from("messages").select("id, status").eq("approval_id", approvalId);
    expect(held).toHaveLength(1);
    expect(held![0]!.status).toBe("pending_approval");
    expect(mockOutbox()).toHaveLength(0);

    // Two clicks at once: only one decision wins.
    const decisions = await Promise.all([
      decideApproval({ workspaceId: ws.id, approvalId, userId: null, decision: "approve" }),
      decideApproval({ workspaceId: ws.id, approvalId, userId: null, decision: "approve" }),
    ]);
    expect(decisions.filter((d) => d.ok)).toHaveLength(1);

    // Execution races (e.g. a retried job) also run once.
    const runs = await Promise.all([executeApproval(ws.id, approvalId), executeApproval(ws.id, approvalId), executeApproval(ws.id, approvalId)]);
    expect(runs.filter((r) => r?.outcome === "executed")).toHaveLength(1);
    expect(mockOutbox()).toHaveLength(1);
    const { data: sent } = await db.from("messages").select("status").eq("approval_id", approvalId);
    expect(sent).toEqual([{ status: "sent" }]);
    const { data: done } = await db.from("approvals").select("status, executed_at").eq("id", approvalId).single();
    expect(done!.status).toBe("approved");
    expect(done!.executed_at).not.toBeNull();
    expect(await executeApproval(ws.id, approvalId)).toBeNull();
  });

  it("approving with an edited draft sends the edited text; declining cancels", async () => {
    await setMode(ws.id, "ask_before_sending");
    const contact = await makeContact(ws.id);
    const ctx = { workspaceId: ws.id, agentId: ws.agentId("lead_responder") };
    const a = (await executeGuardedAction({ type: "send_message", channel: "sms", contactId: contact.id, body: "Draft one" }, ctx)) as { approvalId: string };
    await decideApproval({ workspaceId: ws.id, approvalId: a.approvalId, userId: null, decision: "approve", editedBody: "Edited by the owner" });
    await executeApproval(ws.id, a.approvalId);
    expect(mockOutbox().at(-1)?.body).toBe("Edited by the owner");

    const b = (await executeGuardedAction({ type: "send_message", channel: "sms", contactId: contact.id, body: "Draft two" }, ctx)) as { approvalId: string };
    await decideApproval({ workspaceId: ws.id, approvalId: b.approvalId, userId: null, decision: "decline" });
    expect(await executeApproval(ws.id, b.approvalId)).toBeNull();
    const { data: m } = await db.from("messages").select("status").eq("approval_id", b.approvalId).single();
    expect(m!.status).toBe("cancelled");
  });

  it("Pause all blocks every agent send", async () => {
    await setMode(ws.id, "paused");
    const contact = await makeContact(ws.id);
    for (const key of ["lead_responder", "nurture", "payments", "scheduler"]) {
      const r = await executeGuardedAction(
        { type: "send_message", channel: "sms", contactId: contact.id, body: "hello" },
        { workspaceId: ws.id, agentId: ws.agentId(key) },
      );
      expect(r).toMatchObject({ outcome: "blocked", rule: "pause_all" });
    }
    const threadId = await ensureThread(ws.id, contact.id, "sms");
    const turn = await runAgentTurn({ workspaceId: ws.id, agentKey: "lead_responder", threadId, trigger: { type: "message/inbound", payload: {} } });
    expect(turn.skipped).toBe("paused");
    expect(mockOutbox()).toHaveLength(0);
  });

  it("discount and late-fee proposals always create approvals, even in autopilot with the rules off", async () => {
    await setRule(ws.id, "ask_discount_late_fee", false);
    await setRule(ws.id, "price_talk_handoff", false);
    const contact = await makeContact(ws.id);
    const { data: quote } = await db
      .from("quotes")
      .insert({ workspace_id: ws.id, number: "Q-1", contact_id: contact.id, status: "sent", subtotal_cents: 100_000, total_cents: 100_000 })
      .select("id")
      .single();
    const { data: invoice } = await db
      .from("invoices")
      .insert({ workspace_id: ws.id, number: "INV-1", contact_id: contact.id, status: "overdue", amount_cents: 500_000, due_on: "2026-01-01" })
      .select("id")
      .single();
    const d = await executeGuardedAction(
      { type: "apply_discount", quoteId: quote!.id, discountPct: 5 },
      { workspaceId: ws.id, agentId: ws.agentId("sequence") },
    );
    const f = await executeGuardedAction(
      { type: "apply_late_fee", invoiceId: invoice!.id, feePct: 2 },
      { workspaceId: ws.id, agentId: ws.agentId("payments") },
    );
    expect(d.outcome).toBe("needs_approval");
    expect(f.outcome).toBe("needs_approval");
    const { data: q } = await db.from("quotes").select("discount_cents").eq("id", quote!.id).single();
    expect(q!.discount_cents).toBe(0);

    // Approving applies it once.
    const fid = (f as { approvalId: string }).approvalId;
    await decideApproval({ workspaceId: ws.id, approvalId: fid, userId: null, decision: "approve" });
    await executeApproval(ws.id, fid);
    await executeApproval(ws.id, fid);
    const { data: inv } = await db.from("invoices").select("late_fee_cents").eq("id", invoice!.id).single();
    expect(inv!.late_fee_cents).toBe(10_000);
    await setRule(ws.id, "ask_discount_late_fee", true);
    await setRule(ws.id, "price_talk_handoff", true);
  });

  it("quiet hours defer sends to the morning in the workspace timezone", async () => {
    await setRule(ws.id, "quiet_hours", true, { start: "21:00", end: "08:00" });
    const contact = await makeContact(ws.id);
    // 11:30 PM in Los Angeles (PDT, UTC-7) on 2027-07-10.
    const night = new Date("2027-07-11T06:30:00Z");
    const r = await executeGuardedAction(
      { type: "send_message", channel: "sms", contactId: contact.id, body: "Morning follow-up" },
      { workspaceId: ws.id, agentId: ws.agentId("nurture"), now: night },
    );
    expect(r).toMatchObject({ outcome: "queued_quiet_hours", sendAt: "2027-07-11T15:00:00.000Z" }); // 8:00 AM PDT
    const messageId = (r as { messageId: string }).messageId;
    const { data: m } = await db.from("messages").select("status, scheduled_for").eq("id", messageId).single();
    expect(m!.status).toBe("queued");
    expect(new Date(m!.scheduled_for!).toISOString()).toBe("2027-07-11T15:00:00.000Z");
    expect(mockOutbox()).toHaveLength(0);

    expect(await sendQueuedMessage(messageId, new Date("2027-07-11T10:00:00Z"))).toBeNull(); // 3 AM: not yet
    const sent = await sendQueuedMessage(messageId, new Date("2027-07-11T15:01:00Z"));
    expect(sent?.outcome).toBe("executed");
    expect(mockOutbox()).toHaveLength(1);
    expect(await sendQueuedMessage(messageId, new Date("2027-07-11T15:02:00Z"))).toBeNull(); // never twice
  });

  it("the 4th unanswered outbound is blocked and the thread is flagged", async () => {
    const contact = await makeContact(ws.id);
    const ctx = { workspaceId: ws.id, agentId: ws.agentId("nurture") };
    const send = (body: string) => executeGuardedAction({ type: "send_message", channel: "sms", contactId: contact.id, body }, ctx);
    expect((await send("one")).outcome).toBe("executed");
    expect((await send("two")).outcome).toBe("executed");
    expect((await send("three")).outcome).toBe("executed");
    expect(await send("four")).toMatchObject({ outcome: "blocked", rule: "max_unanswered" });
    expect(mockOutbox()).toHaveLength(3);
    const { data: thread } = await db
      .from("threads")
      .select("ai_enabled, needs_human, status_label, unanswered_outbound_count")
      .eq("contact_id", contact.id)
      .single();
    expect(thread).toMatchObject({ ai_enabled: false, needs_human: true, status_label: "Needs you", unanswered_outbound_count: 3 });
    const { data: tasks } = await db.from("tasks").select("title").eq("contact_id", contact.id);
    expect(tasks).toEqual([{ title: "Lead not responding — try a call" }]);
  });

  it("an inbound reply resets the unanswered count", async () => {
    const contact = await makeContact(ws.id);
    const ctx = { workspaceId: ws.id, agentId: ws.agentId("nurture") };
    await executeGuardedAction({ type: "send_message", channel: "sms", contactId: contact.id, body: "one" }, ctx);
    await executeGuardedAction({ type: "send_message", channel: "sms", contactId: contact.id, body: "two" }, ctx);
    await recordInbound({ workspaceId: ws.id, contactId: contact.id, channel: "sms", body: "Yes still interested" });
    const { data: t } = await db.from("threads").select("unanswered_outbound_count").eq("contact_id", contact.id).single();
    expect(t!.unanswered_outbound_count).toBe(0);
  });

  it("human takeover stops AI replies on that thread", async () => {
    const contact = await makeContact(ws.id);
    const threadId = await ensureThread(ws.id, contact.id, "sms");
    await db.from("threads").update({ ai_enabled: false }).eq("id", threadId);
    const r = await executeGuardedAction(
      { type: "send_message", channel: "sms", contactId: contact.id, threadId, body: "AI reply" },
      { workspaceId: ws.id, agentId: ws.agentId("lead_responder") },
    );
    expect(r).toMatchObject({ outcome: "blocked", rule: "human_takeover" });
    const inbound = await recordInbound({ workspaceId: ws.id, contactId: contact.id, channel: "sms", body: "Hello?" });
    expect(inbound.aiEnabled).toBe(false);
    expect(await respondToThread({ workspaceId: ws.id, threadId, trigger: { type: "message/inbound", payload: {} } })).toBeNull();
    expect(mockOutbox()).toHaveLength(0);
  });

  it("STOP opts the contact out and cancels anything waiting", async () => {
    await setMode(ws.id, "ask_before_sending");
    const contact = await makeContact(ws.id);
    const held = (await executeGuardedAction(
      { type: "send_message", channel: "sms", contactId: contact.id, body: "pending" },
      { workspaceId: ws.id, agentId: ws.agentId("nurture") },
    )) as {
      approvalId: string;
    };
    const r = await recordInbound({ workspaceId: ws.id, contactId: contact.id, channel: "sms", body: "STOP" });
    expect(r.optedOut).toBe(true);
    const { data: a } = await db.from("approvals").select("status").eq("id", held.approvalId).single();
    expect(a!.status).toBe("cancelled");
    await setMode(ws.id, "autopilot");
    const blocked = await executeGuardedAction(
      { type: "send_message", channel: "sms", contactId: contact.id, body: "hi" },
      { workspaceId: ws.id, agentId: ws.agentId("nurture") },
    );
    expect(blocked).toMatchObject({ outcome: "blocked", rule: "consent" });
  });
});
