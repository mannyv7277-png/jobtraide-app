/**
 * Phase 4 acceptance criteria (spec 22), end to end against a real Supabase database in mock mode:
 * a Stripe (test mode) payment updates the invoice and runs the receipt automation; the client
 * portal accepts quotes; QuickBooks sync records ids. Skipped without a Supabase stack.
 */
import Stripe from "stripe";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { POST as stripeWebhook } from "@/app/api/webhooks/stripe/route";
import { POST as quoteDecision } from "@/app/api/portal/quote/[token]/route";
import { POST as payInvoice } from "@/app/api/portal/invoice/[token]/pay/route";
import { clearMockOutbox, mockOutbox } from "@/lib/channels/mock";
import { connectQuickBooksDemo, syncAllToQuickBooks } from "@/lib/integrations/quickbooks";
import { loadPortalQuote } from "@/lib/portal";
import { buildMonthlyReport, monthRange, reportToCsv } from "@/lib/reports";
import { setDb } from "@/lib/supervisor/store";
import { admin, createTestWorkspace, deleteTestWorkspace, hasSupabase, makeContact } from "./helpers";

process.env.INTEGRATIONS_MODE = "mock";
process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_phase4";
delete process.env.STRIPE_SECRET_KEY;
delete process.env.ANTHROPIC_API_KEY;
delete process.env.ANTHROPIC_AUTH_TOKEN;
delete process.env.INNGEST_EVENT_KEY;
delete process.env.INNGEST_DEV;

const stripe = new Stripe("sk_test_unused");

function signed(event: Record<string, unknown>) {
  const payload = JSON.stringify(event);
  const header = stripe.webhooks.generateTestHeaderString({ payload, secret: process.env.STRIPE_WEBHOOK_SECRET! });
  return new Request("http://localhost/api/webhooks/stripe", { method: "POST", body: payload, headers: { "stripe-signature": header } });
}

function checkoutCompleted(id: string, workspaceId: string, invoiceId: string, amount: number, pi: string) {
  return {
    id,
    object: "event",
    type: "checkout.session.completed",
    created: Math.floor(Date.now() / 1000),
    data: {
      object: {
        id: `cs_test_${id}`,
        object: "checkout.session",
        payment_status: "paid",
        amount_total: amount,
        payment_intent: pi,
        client_reference_id: invoiceId,
        metadata: { workspace_id: workspaceId, invoice_id: invoiceId },
      },
    },
  };
}

describe.skipIf(!hasSupabase)("Phase 4 acceptance", () => {
  let ws: Awaited<ReturnType<typeof createTestWorkspace>>;
  const db = hasSupabase ? admin() : (null as never);
  let contactId: string;

  async function invoice(amount: number, extra: Record<string, unknown> = {}) {
    const n = Math.random().toString(36).slice(2, 8);
    const { data, error } = await db
      .from("invoices")
      .insert({ workspace_id: ws.id, contact_id: contactId, number: `INV-${n}`, amount_cents: amount, status: "sent", due_on: "2026-12-31", ...extra })
      .select("id, public_token")
      .single();
    if (error) throw error;
    return data!;
  }

  beforeAll(async () => {
    setDb(db);
    ws = await createTestWorkspace();
    const c = await makeContact(ws.id, { sms_consent: true, preferred_channel: "sms", type: "client" });
    contactId = c.id;
    // The owner switches the receipt automation on (it ships off).
    await db.from("automations").update({ enabled: true }).eq("workspace_id", ws.id).eq("key", "payment_received_receipt");
  });
  afterAll(async () => {
    if (ws) {
      await db.from("workflow_runs").delete().eq("workspace_id", ws.id);
      await db.from("webhook_events").delete().eq("workspace_id", ws.id);
      await db.from("payments").delete().eq("workspace_id", ws.id);
      await db.from("invoices").delete().eq("workspace_id", ws.id);
      await db.from("quotes").delete().eq("workspace_id", ws.id);
      await db.from("wins").delete().eq("workspace_id", ws.id);
      await db.from("ai_usage").delete().eq("workspace_id", ws.id);
      await db.from("appointments").delete().eq("workspace_id", ws.id);
      await db.from("enquiries").delete().eq("workspace_id", ws.id);
      await deleteTestWorkspace(ws.id);
    }
  });

  it("a Stripe (test mode) payment marks the invoice paid and sends the receipt automation", async () => {
    clearMockOutbox();
    const inv = await invoice(125_000);
    const res = await stripeWebhook(signed(checkoutCompleted(`evt_${inv.id.slice(0, 8)}`, ws.id, inv.id, 125_000, `pi_${inv.id.slice(0, 8)}`)));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, result: "recorded" });

    const { data: after } = await db.from("invoices").select("status, paid_cents, paid_at, receipt_sent_at").eq("id", inv.id).single();
    expect(after).toMatchObject({ status: "paid", paid_cents: 125_000 });
    expect(after!.paid_at).toBeTruthy();

    const { data: pays } = await db.from("payments").select("amount_cents, method, external_id").eq("invoice_id", inv.id);
    expect(pays).toEqual([{ amount_cents: 125_000, method: "card", external_id: `stripe:pi_${inv.id.slice(0, 8)}` }]);

    // Receipt automation: payment_recorded → thank-you message → receipt marked sent.
    const { data: wf } = await db.from("automations").select("workflow_id").eq("workspace_id", ws.id).eq("key", "payment_received_receipt").single();
    const { data: runs } = await db.from("workflow_runs").select("status, trigger_payload").eq("workspace_id", ws.id).eq("workflow_id", wf!.workflow_id!);
    expect(runs!.length).toBe(1);
    expect(runs![0]!.status).toBe("succeeded");
    expect(after!.receipt_sent_at).toBeTruthy();
    const receipt = mockOutbox().find((m) => m.body.includes(`for invoice INV-`));
    expect(receipt?.body).toMatch(/We received \$1,250 for invoice INV-\w+\. Balance now \$0\./);
  });

  it("a retried webhook delivery does not record the payment twice", async () => {
    const inv = await invoice(50_000);
    const ev = checkoutCompleted(`evt_retry_${inv.id.slice(0, 6)}`, ws.id, inv.id, 50_000, `pi_retry_${inv.id.slice(0, 6)}`);
    expect((await stripeWebhook(signed(ev))).status).toBe(200);
    const again = await stripeWebhook(signed(ev));
    expect(await again.json()).toMatchObject({ ok: true, duplicate: true });
    // A different event for the same payment intent is also a no-op.
    const other = await stripeWebhook(signed({ ...ev, id: `${ev.id}_2` }));
    expect(await other.json()).toMatchObject({ ok: true, result: "duplicate" });
    const { data: pays } = await db.from("payments").select("id").eq("invoice_id", inv.id);
    expect(pays!.length).toBe(1);
  });

  it("rejects a bad signature and a payment for another workspace's invoice", async () => {
    const inv = await invoice(10_000);
    const bad = new Request("http://localhost/api/webhooks/stripe", {
      method: "POST",
      body: JSON.stringify(checkoutCompleted("evt_bad", ws.id, inv.id, 10_000, "pi_bad")),
      headers: { "stripe-signature": "t=1,v1=deadbeef" },
    });
    expect((await stripeWebhook(bad)).status).toBe(400);
    const other = await createTestWorkspace();
    try {
      const res = await stripeWebhook(signed(checkoutCompleted(`evt_cross_${inv.id.slice(0, 6)}`, other.id, inv.id, 10_000, "pi_cross")));
      expect(await res.json()).toMatchObject({ result: "unknown_invoice" });
      const { data } = await db.from("invoices").select("status").eq("id", inv.id).single();
      expect(data!.status).toBe("sent");
    } finally {
      await db.from("webhook_events").delete().eq("workspace_id", other.id);
      await deleteTestWorkspace(other.id);
    }
  });

  it("a partial payment leaves the invoice partially paid; the portal pays the rest (mock)", async () => {
    const inv = await invoice(80_000);
    await stripeWebhook(signed(checkoutCompleted(`evt_part_${inv.id.slice(0, 6)}`, ws.id, inv.id, 30_000, `pi_part_${inv.id.slice(0, 6)}`)));
    let { data } = await db.from("invoices").select("status, paid_cents").eq("id", inv.id).single();
    expect(data).toEqual({ status: "partially_paid", paid_cents: 30_000 });
    const res = await payInvoice(new Request("http://localhost", { method: "POST" }), { params: Promise.resolve({ token: inv.public_token! }) });
    expect(res.status).toBe(200);
    ({ data } = await db.from("invoices").select("status, paid_cents").eq("id", inv.id).single());
    expect(data).toEqual({ status: "paid", paid_cents: 80_000 });
  });

  it("the client portal shows a sent quote and records acceptance", async () => {
    const { data: q } = await db
      .from("quotes")
      .insert({
        workspace_id: ws.id,
        contact_id: contactId,
        number: `Q-${Date.now().toString(36)}`,
        status: "sent",
        total_cents: 420_000,
        subtotal_cents: 420_000,
        line_items: [{ description: "Deck", qty: 1, total_cents: 420_000 }],
        sent_at: new Date().toISOString(),
      })
      .select("id, public_token")
      .single();
    const loaded = await loadPortalQuote(q!.public_token!);
    expect(loaded?.quote.decidable).toBe(true);
    expect(loaded?.ws.name).toBe("Integration Test Co");
    const call = (body: unknown) =>
      quoteDecision(new Request("http://localhost", { method: "POST", body: JSON.stringify(body) }), { params: Promise.resolve({ token: q!.public_token! }) });
    expect((await call({ decision: "accept", name: "" })).status).toBe(400);
    const ok = await call({ decision: "accept", name: "Pat Client" });
    expect(await ok.json()).toEqual({ ok: true, status: "accepted" });
    const { data: after } = await db.from("quotes").select("status, accepted_name, decided_at").eq("id", q!.id).single();
    expect(after).toMatchObject({ status: "accepted", accepted_name: "Pat Client" });
    expect((await call({ decision: "decline" })).status).toBe(409);
    const { data: notes } = await db.from("notifications").select("title").eq("workspace_id", ws.id).like("title", "%accepted%");
    expect(notes!.length).toBeGreaterThan(0);
    // Drafts and unknown tokens are never served.
    expect(await loadPortalQuote("0".repeat(32))).toBeNull();
    expect(await loadPortalQuote("not-a-token")).toBeNull();
  });

  it("QuickBooks sync (demo) records ids for invoices and payments", async () => {
    await connectQuickBooksDemo(ws.id);
    const r = await syncAllToQuickBooks(ws.id);
    expect(r.error).toBeUndefined();
    const { data: invs } = await db.from("invoices").select("external_ids").eq("workspace_id", ws.id);
    for (const i of invs ?? []) expect((i.external_ids as { qbo_invoice_id?: string }).qbo_invoice_id).toMatch(/^mock-qbo-inv-/);
    const { count } = await db.from("payments").select("id", { count: "exact", head: true }).eq("workspace_id", ws.id);
    const ids = (invs ?? []).flatMap((i) => Object.keys((i.external_ids as { qbo_payment_ids?: object }).qbo_payment_ids ?? {}));
    expect(ids.length).toBe(count);
    // Second sync is a no-op.
    expect(await syncAllToQuickBooks(ws.id)).toEqual({ invoices: 0, payments: 0 });
  });
  it("reports match database totals for the month", async () => {
    const month = "2026-03";
    const TZ = "America/Los_Angeles";
    const at = (d: string) => new Date(`${d}T18:00:00Z`).toISOString();
    const { data: stage } = await db.from("pipeline_stages").select("id").eq("workspace_id", ws.id).order("position").limit(1).single();
    // 3 leads in March (2 website, 1 meta), one on Feb 28 local (outside), one booked site visit.
    const lead = async (source: string, created: string) => {
      const c = await makeContact(ws.id, { source });
      const { data } = await db.from("enquiries").insert({ workspace_id: ws.id, contact_id: c.id, stage_id: stage!.id, created_at: created }).select("id, contact_id").single();
      return data!;
    };
    const e1 = await lead("website", at("2026-03-02"));
    await lead("website", at("2026-03-15"));
    await lead("meta", at("2026-03-31"));
    await lead("website", "2026-03-01T07:59:00Z"); // Feb 28, 11:59 PM in Los Angeles
    await db.from("appointments").insert({
      workspace_id: ws.id, contact_id: e1.contact_id, enquiry_id: e1.id, kind: "site_visit", title: "Visit",
      starts_at: at("2026-03-05"), ends_at: at("2026-03-05"), status: "scheduled",
    });
    const quote = (status: "accepted" | "declined" | "expired", total: number) =>
      db.from("quotes").insert({ workspace_id: ws.id, contact_id: contactId, number: `QR-${Math.random().toString(36).slice(2, 8)}`, status, total_cents: total, sent_at: at("2026-03-03"), decided_at: at("2026-03-20") });
    await quote("accepted", 300_000);
    await quote("accepted", 200_000);
    await quote("declined", 100_000);
    await quote("expired", 50_000);
    const divs = await db.from("workspaces").select("divisions").eq("id", ws.id).single();
    const divisions = divs.data!.divisions as { key: string; label: string }[];
    await db.from("wins").insert([
      { workspace_id: ws.id, contact_id: contactId, division_key: divisions[0]!.key, value_cents: 300_000, won_on: "2026-03-21" },
      { workspace_id: ws.id, contact_id: contactId, division_key: divisions[0]!.key, value_cents: 200_000, won_on: "2026-03-22" },
      { workspace_id: ws.id, contact_id: contactId, division_key: null, value_cents: 75_000, won_on: "2026-03-31" },
      { workspace_id: ws.id, contact_id: contactId, division_key: divisions[0]!.key, value_cents: 999_999, won_on: "2026-04-01" },
    ]);
    await db.from("ai_usage").insert([
      { workspace_id: ws.id, model: "claude-opus-5-5", input_tokens: 1000, output_tokens: 200, cost_usd_micros: 8000, created_at: at("2026-03-10") },
      { workspace_id: ws.id, model: "claude-opus-5-5", input_tokens: 500, output_tokens: 100, cost_usd_micros: 4000, created_at: at("2026-03-11") },
    ]);

    const rep = await buildMonthlyReport(db, { id: ws.id, timezone: TZ, divisions }, month);
    const r = monthRange(month, TZ);

    // Cross-check every headline against direct database totals.
    const { count: leadCount } = await db.from("enquiries").select("id", { count: "exact", head: true }).eq("workspace_id", ws.id).gte("created_at", r.from).lt("created_at", r.to);
    expect(rep.leads.total).toBe(leadCount);
    expect(rep.leads.total).toBe(3);
    expect(rep.leads.bySource).toEqual([{ source: "website", count: 2 }, { source: "meta", count: 1 }]);
    expect(rep.siteVisits).toEqual({ leads: 3, converted: 1, rate: 33.3 });
    expect(rep.quotes).toMatchObject({ sent: 4, accepted: 2, declined: 1, expired: 1, winRate: 50, acceptedValueCents: 500_000 });

    const { data: winRows } = await db.from("wins").select("value_cents").eq("workspace_id", ws.id).gte("won_on", r.fromDate).lt("won_on", r.toDate);
    const winSum = winRows!.reduce((a, w) => a + Number(w.value_cents), 0);
    expect(rep.revenue.totalCents).toBe(winSum);
    expect(rep.revenue.totalCents).toBe(575_000);
    expect(rep.revenue.byDivision).toEqual([
      { key: divisions[0]!.key, label: divisions[0]!.label, cents: 500_000, wins: 2 },
      { key: "none", label: "Unassigned", cents: 75_000, wins: 1 },
    ]);
    expect(rep.ai).toMatchObject({ costMicros: 12_000, inputTokens: 1500, outputTokens: 300, calls: 2 });

    const csv = reportToCsv(rep, "USD", { site_visit: "Site visit", quote: "Quote" });
    expect(csv).toContain("revenue,total,5750.00,3 wins");
    expect(csv).toContain("leads_by_source,website,2,");
    expect(csv.split("\r\n")[0]).toBe("section,item,value,detail");
  });
});
