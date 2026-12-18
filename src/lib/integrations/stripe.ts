import "server-only";
import Stripe from "stripe";
import { integrationsMode } from "@/lib/channels";
import { db, logActivity, notify, type FullWorkspace } from "@/lib/supervisor/store";
import { formatMoney } from "@/lib/tenant/format";
import type { Json } from "@/types/database";

/**
 * Spec 15 / Phase 4: Stripe payments. Every invoice's payment link is its client portal page
 * (/portal/invoice/{token}); the Pay button there opens a fresh Stripe Checkout Session in live mode,
 * so links never expire. The signed webhook records the payment once (idempotent by payment intent)
 * and fires `payment_recorded`, which runs the receipt automation. Mock mode records a test payment
 * straight from the portal so the flow can be demoed without a Stripe account.
 *
 * A workspace can take payments into its own Stripe account with Connect: set
 * integrations.stripe.account_id (acct_...). Without it, payments go to the platform account.
 */
export interface StripeConfig {
  account_id?: string | null;
}

let client: Stripe | null | undefined;
export function stripe(): Stripe | null {
  if (client === undefined) client = process.env.STRIPE_SECRET_KEY ? new Stripe(process.env.STRIPE_SECRET_KEY) : null;
  return client;
}

export function stripeLive(): boolean {
  return integrationsMode() === "live" && !!process.env.STRIPE_SECRET_KEY;
}

export function stripeConfig(ws: { integrations: Record<string, unknown> }): StripeConfig {
  return (ws.integrations?.stripe ?? {}) as StripeConfig;
}

/** Public base URL for a tenant: its custom domain, else its platform subdomain, else the app URL. */
export function workspaceBaseUrl(ws: { slug: string; custom_domain?: string | null }): string {
  if (ws.custom_domain) return `https://${ws.custom_domain}`;
  const root = process.env.PLATFORM_ROOT_DOMAIN;
  if (root && process.env.NODE_ENV === "production") return `https://${ws.slug}.${root}`;
  return (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
}

export function invoicePortalUrl(ws: { slug: string; custom_domain?: string | null }, token: string) {
  return `${workspaceBaseUrl(ws)}/portal/invoice/${token}`;
}
export function quotePortalUrl(ws: { slug: string; custom_domain?: string | null }, token: string) {
  return `${workspaceBaseUrl(ws)}/portal/quote/${token}`;
}

/** Make sure an invoice has a payment link (its portal page). Returns the URL. */
export async function ensurePaymentLink(workspaceId: string, invoiceId: string): Promise<string | null> {
  const { data: inv } = await db()
    .from("invoices")
    .select("id, public_token, payment_link_url, workspaces!inner(slug, custom_domain)")
    .eq("workspace_id", workspaceId)
    .eq("id", invoiceId)
    .maybeSingle();
  if (!inv?.public_token) return null;
  const ws = inv.workspaces as unknown as { slug: string; custom_domain: string | null };
  const url = invoicePortalUrl(ws, inv.public_token);
  if (inv.payment_link_url !== url) await db().from("invoices").update({ payment_link_url: url }).eq("id", inv.id);
  return url;
}

export function balanceCents(inv: { amount_cents: number; late_fee_cents: number | null; paid_cents: number }) {
  return Math.max(0, inv.amount_cents + (inv.late_fee_cents ?? 0) - inv.paid_cents);
}

/** Live mode: a Checkout Session for the invoice's open balance. */
export async function createCheckoutSession(
  ws: FullWorkspace & { custom_domain?: string | null },
  inv: { id: string; number: string; public_token: string; amount_cents: number; late_fee_cents: number | null; paid_cents: number; contactEmail?: string | null },
): Promise<string> {
  const s = stripe();
  if (!s) throw new Error("Stripe is not configured");
  const due = balanceCents(inv);
  if (due <= 0) throw new Error("This invoice is already paid");
  const back = invoicePortalUrl(ws, inv.public_token);
  const metadata = { workspace_id: ws.id, invoice_id: inv.id };
  const account = stripeConfig(ws).account_id ?? undefined;
  const session = await s.checkout.sessions.create(
    {
      mode: "payment",
      line_items: [
        {
          quantity: 1,
          price_data: { currency: ws.currency.toLowerCase(), unit_amount: due, product_data: { name: `${ws.name} · Invoice ${inv.number}` } },
        },
      ],
      customer_email: inv.contactEmail ?? undefined,
      client_reference_id: inv.id,
      metadata,
      payment_intent_data: { metadata },
      success_url: `${back}?paid=1`,
      cancel_url: back,
    },
    account ? { stripeAccount: account } : undefined,
  );
  const { data: cur } = await db().from("invoices").select("external_ids").eq("id", inv.id).single();
  const external_ids = { ...((cur?.external_ids ?? {}) as Record<string, unknown>), stripe_checkout_session_id: session.id };
  await db()
    .from("invoices")
    .update({ external_ids: external_ids as NonNullable<Json> })
    .eq("id", inv.id);
  if (!session.url) throw new Error("Stripe did not return a checkout URL");
  return session.url;
}

/**
 * Record a payment once and run the side effects: activity log, owner notification, the
 * `payment_recorded` trigger (receipt automation) and the QuickBooks sync. Returns the payment id,
 * or null when this external payment was already recorded (a webhook retry).
 */
export async function recordInvoicePayment(args: {
  workspaceId: string;
  invoiceId: string;
  amountCents: number;
  method: string;
  externalId: string;
  receivedAt?: string;
  source: string;
}): Promise<string | null> {
  const { data: paymentId, error } = await db().rpc("record_invoice_payment", {
    p_workspace_id: args.workspaceId,
    p_invoice_id: args.invoiceId,
    p_amount_cents: args.amountCents,
    p_method: args.method,
    p_external_id: args.externalId,
    p_received_at: args.receivedAt ?? new Date().toISOString(),
  });
  if (error) throw new Error(`record_invoice_payment failed: ${error.message}`);
  if (!paymentId) return null;

  const [{ data: inv }, { data: ws }] = await Promise.all([
    db().from("invoices").select("number, contact_id, job_id, status").eq("id", args.invoiceId).single(),
    db().from("workspaces").select("currency, locale, timezone").eq("id", args.workspaceId).single(),
  ]);
  const amount = formatMoney(args.amountCents, ws ?? undefined);
  await logActivity({
    workspaceId: args.workspaceId,
    actorType: "system",
    action: "payment.recorded",
    entityType: "invoice",
    entityId: args.invoiceId,
    summary: `${amount} received for invoice ${inv?.number ?? ""} via ${args.source}`,
  });
  await notify(args.workspaceId, `Payment received: ${amount}`, `Invoice ${inv?.number ?? ""} is now ${inv?.status?.replace("_", " ") ?? "updated"}`, "/invoices?filter=all");

  const { fireTrigger } = await import("@/lib/workflows/hooks");
  await fireTrigger(
    args.workspaceId,
    "payment_recorded",
    { invoiceId: args.invoiceId, contactId: inv?.contact_id, jobId: inv?.job_id, amount },
    `payment:${paymentId}`,
  );
  const { syncPaymentToQuickBooks } = await import("./quickbooks");
  await syncPaymentToQuickBooks(args.workspaceId, paymentId).catch((e) => console.error("[quickbooks] payment sync failed", e));
  return paymentId;
}

/** Verify and parse a webhook delivery. Throws on a bad signature. */
export function verifyStripeEvent(raw: string, signature: string | null, secret: string): Stripe.Event {
  const s = stripe() ?? new Stripe("sk_test_signature_only");
  return s.webhooks.constructEvent(raw, signature ?? "", secret);
}

/** Apply a verified Stripe event. Returns what happened, for the webhook log. */
export async function handleStripeEvent(event: Stripe.Event): Promise<string> {
  if (event.type !== "checkout.session.completed" && event.type !== "checkout.session.async_payment_succeeded") return "ignored";
  const session = event.data.object as Stripe.Checkout.Session;
  if (session.payment_status !== "paid") return "not_paid_yet";
  const workspaceId = session.metadata?.workspace_id;
  const invoiceId = session.metadata?.invoice_id ?? session.client_reference_id ?? undefined;
  if (!workspaceId || !invoiceId) return "no_invoice";
  // The invoice must belong to the workspace named in the metadata.
  const { data: inv } = await db().from("invoices").select("id").eq("workspace_id", workspaceId).eq("id", invoiceId).maybeSingle();
  if (!inv) return "unknown_invoice";
  const pi = typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id;
  const id = await recordInvoicePayment({
    workspaceId,
    invoiceId,
    amountCents: session.amount_total ?? 0,
    method: "card",
    externalId: `stripe:${pi ?? session.id}`,
    receivedAt: new Date(event.created * 1000).toISOString(),
    source: "Stripe",
  });
  return id ? "recorded" : "duplicate";
}
