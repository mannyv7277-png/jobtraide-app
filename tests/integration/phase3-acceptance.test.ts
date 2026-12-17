/**
 * Phase 3 acceptance criteria (spec 22), end to end against a real Supabase database in mock mode:
 * seed workflow dry run + live run, automation switch gating runs, 6 AM weather check, supplier
 * email parsing with the 5% flag, and Build with AI drafts. Skipped without a Supabase stack.
 */
import { fromZonedTime, formatInTimeZone } from "date-fns-tz";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { clearMockOutbox, mockOutbox } from "@/lib/channels/mock";
import { handleSupplierEmail } from "@/lib/inbound/supplier";
import { runScheduledAutomations } from "@/lib/jobs/scheduled";
import { decideApproval } from "@/lib/supervisor/approvals";
import { ensureThread, setDb } from "@/lib/supervisor/store";
import { buildWorkflowWithAi } from "@/lib/workflows/build-ai";
import { dispatchTrigger } from "@/lib/workflows/dispatch";
import { advanceRun, dryRunWorkflow } from "@/lib/workflows/executor";
import { handlers } from "@/inngest/handlers";
import { agentKeys, createDraftWorkflow, publishWorkflow } from "@/lib/workflows/manage";
import { validateGraph } from "@/lib/workflows/validate";
import { admin, createTestWorkspace, deleteTestWorkspace, hasSupabase, makeContact, setMode } from "./helpers";

process.env.INTEGRATIONS_MODE = "mock";
delete process.env.ANTHROPIC_API_KEY;
delete process.env.ANTHROPIC_AUTH_TOKEN;
delete process.env.INNGEST_EVENT_KEY;
delete process.env.INNGEST_DEV;

const TZ = "America/Los_Angeles";

describe.skipIf(!hasSupabase)("Phase 3 acceptance", () => {
  let ws: Awaited<ReturnType<typeof createTestWorkspace>>;
  const db = hasSupabase ? admin() : (null as never);

  const automation = async (key: string) => {
    const { data } = await db.from("automations").select("id, workflow_id, enabled").eq("workspace_id", ws.id).eq("key", key).single();
    return data!;
  };

  async function qualifiedLead(budgetCents: number) {
    const contact = await makeContact(ws.id, { sms_consent: true, preferred_channel: "sms" });
    const { data: stage } = await db.from("pipeline_stages").select("id").eq("workspace_id", ws.id).order("position").limit(1).single();
    const { data: enquiry } = await db
      .from("enquiries")
      .insert({
        workspace_id: ws.id,
        contact_id: contact.id,
        stage_id: stage!.id,
        budget_cents: budgetCents,
        in_service_area: true,
        qualified: true,
        summary: "Deck",
      })
      .select("id")
      .single();
    const threadId = await ensureThread(ws.id, contact.id, "sms", { enquiryId: enquiry!.id });
    await db
      .from("messages")
      .insert({
        workspace_id: ws.id,
        thread_id: threadId,
        contact_id: contact.id,
        direction: "inbound",
        channel: "sms",
        status: "delivered",
        body: "Hi, I need a new deck",
      });
    return { contactId: contact.id, enquiryId: enquiry!.id, threadId };
  }

  beforeAll(async () => {
    setDb(db);
    ws = await createTestWorkspace({ timezone: TZ });
  });
  afterAll(async () => {
    if (ws) {
      await db.from("workflow_runs").delete().eq("workspace_id", ws.id);
      await db.from("supplier_quotes").delete().eq("workspace_id", ws.id);
      await db.from("jobs").delete().eq("workspace_id", ws.id);
      await deleteTestWorkspace(ws.id);
    }
  });
  beforeEach(async () => {
    clearMockOutbox();
    await setMode(ws.id, "autopilot");
  });

  it("every automation is provisioned with an active, valid workflow", async () => {
    const { data } = await db.from("automations").select("key, workflow_id, workflows(status, published_graph_json)").eq("workspace_id", ws.id);
    expect(data).toHaveLength(18);
    const keys = await agentKeys(ws.id);
    for (const a of data!) {
      const wf = a.workflows as unknown as { status: string; published_graph_json: unknown };
      expect(wf.status, a.key).toBe("active");
      expect(validateGraph(wf.published_graph_json, { agentKeys: keys }).ok, a.key).toBe(true);
    }
  });

  it("the seed workflow runs end to end in dry run and shows step outputs", async () => {
    const lead = await qualifiedLead(4_000_000);
    const { workflow_id } = await automation("web_lead_intake");
    const res = await dryRunWorkflow({ workspaceId: ws.id, workflowId: workflow_id!, payload: { source: "website", ...lead } });
    expect(res.status, JSON.stringify({ error: res.error, steps: res.steps.map((x) => [x.node_id, x.status, x.error]) })).toBe("succeeded");
    const types = res.steps.map((s) => s.node_type);
    expect(types).toEqual(["trigger", "crm_action", "ai_agent", "condition", "calendar_action", "channel_action"]);
    expect(res.steps.every((s) => s.output != null)).toBe(true);
    const cond = res.steps.find((s) => s.node_type === "condition")!.output as { result: boolean };
    expect(cond.result).toBe(true);
    expect(res.drafts.some((d) => d.body.includes("booked"))).toBe(true);
    // Nothing real happened.
    expect(mockOutbox()).toHaveLength(0);
    const { count } = await db.from("appointments").select("id", { count: "exact", head: true }).eq("contact_id", lead.contactId);
    expect(count).toBe(0);
    const { data: run } = await db.from("workflow_runs").select("is_dry_run").eq("id", res.runId).single();
    expect(run!.is_dry_run).toBe(true);
  });

  it("a live run books (mock) and sends the confirmation through the guardrails", async () => {
    const lead = await qualifiedLead(4_000_000);
    const { runIds } = await dispatchTrigger({
      workspaceId: ws.id,
      triggerType: "lead_received",
      payload: { source: "website", channel: "sms", ...lead },
      dedupeKey: `lead:${lead.enquiryId}`,
    });
    const { workflow_id } = await automation("web_lead_intake");
    const { data: mine } = await db.from("workflow_runs").select("id").in("id", runIds).eq("workflow_id", workflow_id!).single();
    const state = await advanceRun(mine!.id);
    expect(state).toEqual({ state: "done", status: "succeeded" });

    const { data: appt } = await db.from("appointments").select("id, status, booked_by_agent_id").eq("contact_id", lead.contactId).single();
    expect(appt!.status).toBe("booked");
    const { data: msgs } = await db.from("messages").select("body, status, provider_message_id").eq("thread_id", lead.threadId).eq("direction", "outbound");
    const confirmation = msgs!.find((m) => m.body?.includes("You're booked"));
    expect(confirmation?.status).toBe("sent");
    expect(confirmation?.provider_message_id).toMatch(/^mock_/);
    const { data: steps } = await db.from("workflow_run_steps").select("node_id, status").eq("run_id", mine!.id).order("started_at");
    expect(steps!.map((s) => s.node_id)).toEqual(["t1", "c1", "a1", "d1", "b1", "s1"]);
    // The same lead doesn't start a second run.
    const again = await dispatchTrigger({
      workspaceId: ws.id,
      triggerType: "lead_received",
      payload: { source: "website", ...lead },
      dedupeKey: `lead:${lead.enquiryId}`,
    });
    expect(again.runIds).toHaveLength(0);
  });

  it("disabling an automation stops its runs, including waiting ones", async () => {
    const a = await automation("old_lead_reactivation");
    const contact = await makeContact(ws.id, { sms_consent: true });
    const first = await dispatchTrigger({
      workspaceId: ws.id,
      triggerType: "lead_reactivation",
      payload: { contactId: contact.id },
      dedupeKey: `t1:${contact.id}`,
    });
    expect(first.runIds).toHaveLength(1);

    await db.from("automations").update({ enabled: false }).eq("id", a.id);
    const off = await dispatchTrigger({
      workspaceId: ws.id,
      triggerType: "lead_reactivation",
      payload: { contactId: contact.id },
      dedupeKey: `t2:${contact.id}`,
    });
    expect(off.runIds).toHaveLength(0);
    expect(off.skipped[0]).toMatch(/automation is off/);
    // A run that was already queued is cancelled when it next advances.
    expect(await advanceRun(first.runIds[0]!)).toEqual({ state: "done", status: "cancelled" });
    expect(mockOutbox()).toHaveLength(0);
    await db.from("automations").update({ enabled: true }).eq("id", a.id);
  });

  it("the 6 AM weather check proposes a reschedule only for weather-sensitive jobs", async () => {
    const today = formatInTimeZone(new Date(), TZ, "yyyy-MM-dd");
    const tomorrow = formatInTimeZone(new Date(Date.now() + 86_400_000), TZ, "yyyy-MM-dd");
    await db
      .from("workspaces")
      .update({
        weather: {
          lat: 37.7,
          lon: -122.4,
          rules: { rain_probability_pct: 60 },
          mock_forecast: { [tomorrow]: { rain_probability_pct: 90, wind_mph: 10, temp_min_f: 50, temp_max_f: 58 } },
        },
      })
      .eq("id", ws.id);
    const contact = await makeContact(ws.id, { sms_consent: true });
    const at10 = fromZonedTime(`${tomorrow}T10:00:00`, TZ).toISOString();
    const at11 = fromZonedTime(`${tomorrow}T11:00:00`, TZ).toISOString();
    const mk = async (title: string, sensitive: boolean) => {
      const { data: job } = await db
        .from("jobs")
        .insert({ workspace_id: ws.id, contact_id: contact.id, title, weather_sensitive: sensitive, status: "scheduled" })
        .select("id")
        .single();
      const { data: appt } = await db
        .from("appointments")
        .insert({ workspace_id: ws.id, contact_id: contact.id, job_id: job!.id, title, starts_at: at10, ends_at: at11, status: "booked", kind: "job_day" })
        .select("id")
        .single();
      return appt!.id;
    };
    const roof = await mk("Roof tear-off", true);
    const kitchen = await mk("Kitchen cabinets", false);

    // 7 AM local: not the weather hour, nothing happens.
    await runScheduledAutomations(fromZonedTime(`${today}T07:05:00`, TZ), { workspaceId: ws.id, only: "weather" });
    let { data: approvals } = await db.from("approvals").select("id, kind, action_payload, status").eq("workspace_id", ws.id).eq("kind", "reschedule");
    expect(approvals).toHaveLength(0);

    // 6 AM local: one proposal, for the weather-sensitive job only.
    const summary = await runScheduledAutomations(fromZonedTime(`${today}T06:05:00`, TZ), { workspaceId: ws.id, only: "weather" });
    expect(summary.weather_risk).toBe(1);
    ({ data: approvals } = await db.from("approvals").select("id, kind, action_payload, status").eq("workspace_id", ws.id).eq("kind", "reschedule"));
    expect(approvals).toHaveLength(1);
    expect(JSON.stringify(approvals![0]!.action_payload)).toContain(roof);
    expect(JSON.stringify(approvals![0]!.action_payload)).not.toContain(kitchen);
    // Nothing moved or was sent before the owner approves.
    const { data: before } = await db.from("appointments").select("starts_at").eq("id", roof).single();
    expect(new Date(before!.starts_at).toISOString()).toBe(at10);
    expect(mockOutbox()).toHaveLength(0);
    const { data: run } = await db.from("workflow_runs").select("id, status").eq("waiting_approval_id", approvals![0]!.id).single();
    expect(run!.status).toBe("needs_approval");

    // Approve: the appointment moves, the client is told, and the run finishes.
    const decided = await decideApproval({ workspaceId: ws.id, approvalId: approvals![0]!.id, userId: null, decision: "approve" } as never);
    expect(decided).toMatchObject({ ok: true, status: "approved" });
    await handlers["approval/decided"]({ workspaceId: ws.id, approvalId: approvals![0]!.id, decision: "approve" });
    const { data: done } = await db.from("workflow_runs").select("status").eq("id", run!.id).single();
    expect(done!.status).toBe("succeeded");
    expect(mockOutbox().length).toBe(1); // the client was told
    const { data: after } = await db.from("appointments").select("starts_at, status").eq("id", roof).single();
    expect(new Date(after!.starts_at).getTime()).toBeGreaterThan(new Date(at10).getTime());
  });

  it("a supplier email creates a parsed supplier quote and flags variance over 5%", async () => {
    const contact = await makeContact(ws.id);
    const { data: job } = await db
      .from("jobs")
      .insert({ workspace_id: ws.id, contact_id: contact.id, title: "Hillside Deck", status: "in_progress", budget_materials_cents: 100_000 })
      .select("id")
      .single();
    await db.from("suppliers").insert({ workspace_id: ws.id, name: "Brookfield Timber", email: "quotes@brookfield.example.com" });

    const res = await handleSupplierEmail(ws.id, {
      fromEmail: "Quotes@Brookfield.example.com",
      fromName: "Brookfield Timber",
      subject: "Quote for Hillside Deck",
      text: "12 x 2x6x12 SPF @ $8.45 ea\n40 x Joist hangers @ 1.85\nDecking boards | 60 | ea | 12.50\nTotal: $1,075.40",
      providerMessageId: `pm-${Date.now()}`,
    });
    expect(res.supplierQuoteId).toBeTruthy();
    const { data: sq } = await db.from("supplier_quotes").select("*").eq("id", res.supplierQuoteId!).single();
    expect(sq).toMatchObject({ job_id: job!.id, total_cents: 107_540, budget_cents: 100_000, flagged: true });
    expect(Number(sq!.variance_pct)).toBeCloseTo(7.54, 2);
    expect((sq!.items as unknown[]).length).toBe(3);
    expect(sq!.source_message_id).toBe(res.messageId);
    // supplier_price_watch ran: the owner gets a task about it.
    const { data: tasks } = await db.from("tasks").select("title").eq("workspace_id", ws.id).ilike("title", "%Brookfield%");
    expect(tasks!.length).toBeGreaterThan(0);

    // Within 5% is stored but not flagged.
    const ok = await handleSupplierEmail(ws.id, {
      fromEmail: "quotes@brookfield.example.com",
      subject: "Revised quote Hillside Deck",
      text: "12 x 2x6x12 SPF @ $8.45\n40 x Joist hangers @ 1.85\nDecking boards | 60 | ea | 12.50\nTotal: $1,075.40",
    });
    const { data: sq2 } = await db.from("supplier_quotes").select("flagged, variance_pct").eq("id", ok.supplierQuoteId!).single();
    expect(sq2!.flagged).toBe(false);
    expect(Number(sq2!.variance_pct)).toBe(0); // same prices as last time
  });

  it("Build with AI produces a valid draft workflow that never auto-activates", async () => {
    const keys = await agentKeys(ws.id);
    const draft = await buildWorkflowWithAi(ws.id, "When someone misses a call, text them back on WhatsApp and follow up after 2 days", keys);
    expect(draft.issues).toEqual([]);
    expect(validateGraph(draft.graph, { agentKeys: keys }).ok).toBe(true);
    const id = await createDraftWorkflow(ws.id, { name: draft.name, graph: draft.graph, createdByAi: true, ownerAgentKey: draft.ownerAgentKey });
    const { data: wf } = await db.from("workflows").select("status, trigger_type, created_by_ai, published_graph_json").eq("id", id).single();
    expect(wf).toMatchObject({ status: "draft", trigger_type: "missed_call", created_by_ai: true, published_graph_json: null });
    // Drafts don't run.
    const r = await dispatchTrigger({ workspaceId: ws.id, triggerType: "missed_call", payload: {}, dedupeKey: `x:${id}` });
    const { count } = await db.from("workflow_runs").select("id", { count: "exact", head: true }).eq("workflow_id", id);
    expect(count).toBe(0);
    expect(r).toBeTruthy();
    // Publishing validates and activates it.
    expect(await publishWorkflow(ws.id, id)).toEqual({ ok: true });
    await db.from("workflows").update({ status: "archived" }).eq("id", id);
  });
});
