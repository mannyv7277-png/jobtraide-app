/**
 * Invoice payment options, end to end against a real Supabase database in mock mode: Record payment
 * for checks/Zelle/bank transfers, payment instructions on the portal, and Stripe Connect webhooks
 * for a contractor's own account. Skipped without a Supabase stack.
 */
import Stripe from "stripe";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { POST as stripeWebhook } from "@/app/api/webhooks/stripe/route";
import { POST as payInvoice } from "@/app/api/portal/invoice/[token]/pay/route";
import { connectStripeDemo, disconnectStripe } from "@/lib/integrations/stripe-connect";
import { recordManualPayment } from "@/lib/payments";
import { loadPortalInvoice } from "@/lib/portal";
import { setDb } from "@/lib/supervisor/store";
import { admin, createTestWorkspace, deleteTestWorkspace, hasSupabase, makeContact } from "./helpers";

process.env.INTEGRATIONS_MODE = "mock";
process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_platform";
process.env.STRIPE_CONNECT_WEBHOOK_SECRET = "whsec_test_connect";
delete process.env.STRIPE_SECRET_KEY;
delete process.env.ANTHROPIC_API_KEY;
delete process.env.ANTHROPIC_AUTH_TOKEN;
delete process.env.INNGEST_EVENT_KEY;
delete process.env.INNGEST_DEV;

const stripe = new Stripe("sk_test_unused");
const TODAY = "2026-12-19";

describe.skipIf(!hasSupabase)("Invoice payment options", () => {
  let ws: Awaited<ReturnType<typeof createTestWorkspace>>;
  const db = hasSupabase ? admin() : (null as never);
  let contactId: string;

  async function invoice(amount: number, extra: Record<string, unknown> = {}) {
    const n = Math.random().toString(36).slice(2, 8);
    const { data, error } = await db
      .from("invoices")
      .insert({ workspace_id: ws.id, contact_id: contactId, number: `INV-${n}`, amount_cents: amount, status: "sent", due_on: "2026-12-31", ...extra })
      .select("id, number, public_token")
      .single();
    if (error) throw error;
    return data!;
  }

  const manual = (invoiceId: string, amount: number, extra: Record<string, unknown> = {}) =>
    recordManualPayment({
      workspaceId: ws.id,
      userId: null,
      today: TODAY,
      input: { invoice_id: invoiceId, amount, method: "check", received_on: "2026-12-18", reference: "1042", note: null, ...extra },
    });

  beforeAll(async () => {
    setDb(db);
    ws = await createTestWorkspace();
    const c = await makeContact(ws.id, { sms_consent: true, preferred_channel: "sms", type: "client" });
    contactId = c.id;
    await db.from("automations").update({ enabled: true }).eq("workspace_id", ws.id).eq("key", "payment_received_receipt");
  });
  afterAll(async () => {
    if (ws) {
      await db.from("workflow_runs").delete().eq("workspace_id", ws.id);
      await db.from("webhook_events").delete().eq("workspace_id", ws.id);
      await db.from("payments").delete().eq("workspace_id", ws.id);
      await db.from("invoices").delete().eq("workspace_id", ws.id);
      await deleteTestWorkspace(ws.id);
    }
  });

  it("Record payment: a check part-pays, Zelle pays the rest, and the receipt automation runs", async () => {
    const inv = await invoice(100_000);
    const first = await manual(inv.id, 40_000);
    expect(first).toMatchObject({ ok: true, status: "partially_paid" });
    const second = await manual(inv.id, 60_000, { method: "zelle", reference: null, note: "Paid by spouse" });
    expect(second).toMatchObject({ ok: true, status: "paid" });

    const { data: after } = await db.from("invoices").select("status, paid_cents, paid_at, receipt_sent_at").eq("id", inv.id).single();
    expect(after).toMatchObject({ status: "paid", paid_cents: 100_000 });
    expect(after!.paid_at).toBeTruthy();
    const { data: pays } = await db
      .from("payments")
      .select("amount_cents, method, reference, note, external_id")
      .eq("invoice_id", inv.id)
      .order("amount_cents");
    expect(pays).toMatchObject([
      { amount_cents: 40_000, method: "check", reference: "1042", note: null },
      { amount_cents: 60_000, method: "zelle", reference: null, note: "Paid by spouse" },
    ]);
    for (const p of pays!) expect(p.external_id).toMatch(/^manual:/);
    const { data: runs } = await db.from("workflow_runs").select("id").eq("workspace_id", ws.id);
    expect(runs!.length).toBeGreaterThanOrEqual(2);
  });

  it("Record payment refuses overpayment, future dates, drafts, void, paid and other workspaces' invoices", async () => {
    const inv = await invoice(20_000);
    expect(await manual(inv.id, 20_001)).toMatchObject({ ok: false });
    expect(await manual(inv.id, 5_000, { received_on: "2026-12-20" })).toMatchObject({ ok: false });
    const draft = await invoice(10_000, { status: "draft" });
    expect(await manual(draft.id, 10_000)).toMatchObject({ ok: false, error: expect.stringMatching(/Send the invoice/) });
    const voided = await invoice(10_000, { status: "void" });
    expect(await manual(voided.id, 10_000)).toMatchObject({ ok: false });
    expect(await manual(inv.id, 20_000)).toMatchObject({ ok: true, status: "paid" });
    expect(await manual(inv.id, 1)).toMatchObject({ ok: false, error: expect.stringMatching(/already paid/) });

    const other = await createTestWorkspace();
    try {
      const r = await recordManualPayment({
        workspaceId: other.id,
        userId: null,
        today: TODAY,
        input: { invoice_id: (await invoice(5_000)).id, amount: 5_000, method: "cash", received_on: TODAY, reference: null, note: null },
      });
      expect(r).toMatchObject({ ok: false, error: "Invoice not found." });
    } finally {
      await deleteTestWorkspace(other.id);
    }
  });

  it("the portal shows payment instructions and never other settings", async () => {
    const { data: w } = await db.from("workspaces").select("settings").eq("id", ws.id).single();
    const settings = {
      ...((w?.settings ?? {}) as Record<string, unknown>),
      payment_options: { instructions: "Zelle to pay@example.com", link_url: "https://paypal.me/example", link_label: "PayPal" },
    };
    await db
      .from("workspaces")
      .update({ settings: settings as never })
      .eq("id", ws.id);
    const inv = await invoice(15_000);
    const loaded = await loadPortalInvoice(inv.public_token!);
    expect(loaded?.paymentOptions).toEqual({ instructions: "Zelle to pay@example.com", link_url: "https://paypal.me/example", link_label: "PayPal" });
    expect(JSON.stringify(loaded)).not.toContain("website_lead_key");
  });

  it("Connect: a payment on the contractor's own account is recorded; another account's event is refused", async () => {
    const cfg = await connectStripeDemo(ws.id);
    // A real connected account id (the demo flag only matters for charging, not for webhooks).
    const accountId = "acct_test_connect1";
    await db
      .from("workspaces")
      .update({ integrations: { stripe: { ...cfg, account_id: accountId, demo: false, card_payments_status: "active" } } as never })
      .eq("id", ws.id);
    const inv = await invoice(30_000);
    const event = (id: string, account: string) => ({
      id,
      object: "event",
      account,
      type: "checkout.session.completed",
      created: Math.floor(Date.now() / 1000),
      data: {
        object: {
          id: `cs_${id}`,
          object: "checkout.session",
          payment_status: "paid",
          amount_total: 30_000,
          payment_intent: `pi_${id}`,
          client_reference_id: inv.id,
          metadata: { workspace_id: ws.id, invoice_id: inv.id },
        },
      },
    });
    const send = (ev: Record<string, unknown>) => {
      const payload = JSON.stringify(ev);
      const header = stripe.webhooks.generateTestHeaderString({ payload, secret: process.env.STRIPE_CONNECT_WEBHOOK_SECRET! });
      return stripeWebhook(new Request("http://localhost/api/webhooks/stripe", { method: "POST", body: payload, headers: { "stripe-signature": header } }));
    };
    const wrong = await send(event(`evt_wrong_${inv.id.slice(0, 6)}`, "acct_someone_else"));
    expect(await wrong.json()).toMatchObject({ ok: true, result: "wrong_account" });
    const right = await send(event(`evt_right_${inv.id.slice(0, 6)}`, accountId));
    expect(await right.json()).toMatchObject({ ok: true, result: "recorded" });
    const { data } = await db.from("invoices").select("status").eq("id", inv.id).single();
    expect(data!.status).toBe("paid");
  });

  it("demo Connect still lets the portal take a mock payment, and disconnect clears it", async () => {
    await connectStripeDemo(ws.id);
    const inv = await invoice(12_000);
    const res = await payInvoice(new Request("http://localhost", { method: "POST" }), { params: Promise.resolve({ token: inv.public_token! }) });
    expect(res.status).toBe(200);
    const { data } = await db.from("invoices").select("status").eq("id", inv.id).single();
    expect(data!.status).toBe("paid");
    await disconnectStripe(ws.id);
    const { data: w } = await db.from("workspaces").select("integrations").eq("id", ws.id).single();
    expect((w!.integrations as Record<string, unknown>).stripe).toBeUndefined();
  });
});
