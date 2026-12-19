import type { Metadata } from "next";
import { PayButton } from "@/components/portal/pay-button";
import { PortalNotFound, PortalShell } from "@/components/portal/portal-shell";
import { StatusBadge } from "@/components/shared/status";
import { integrationsMode } from "@/lib/channels";
import { chargeAccount, stripeConfig, stripeLive } from "@/lib/integrations/stripe";
import { hasPaymentOptions } from "@/lib/payment-options";
import { loadPortalInvoice } from "@/lib/portal";
import { formatDate, formatMoney, workspaceToday } from "@/lib/tenant/format";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

/** Public invoice view + pay (the invoice's payment link). Reached only by the invoice's token. */
export default async function PortalInvoicePage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ paid?: string }> }) {
  const { token } = await params;
  const { paid } = await searchParams;
  const loaded = await loadPortalInvoice(token);
  if (!loaded) return <PortalNotFound />;
  const { ws, invoice, integrations, paymentOptions } = loaded;
  const money = (c: number | null | undefined) => formatMoney(c, ws);
  const overdue = invoice.status !== "paid" && !!invoice.due_on && invoice.due_on < workspaceToday(ws.timezone);
  // A connected Stripe account can take cards once Stripe has activated it (unknown = older setup).
  const stripeCfg = stripeConfig({ integrations });
  const accountReady = !chargeAccount(stripeCfg) || stripeCfg.card_payments_status == null || stripeCfg.card_payments_status === "active";
  const canPay = invoice.balance_cents > 0 && ((stripeLive() && accountReady) || integrationsMode() !== "live");
  const otherWays = invoice.status !== "paid" && invoice.balance_cents > 0 && hasPaymentOptions(paymentOptions);

  return (
    <PortalShell ws={ws}>
      {paid && invoice.status !== "paid" ? (
        <p role="status" className="mb-4 rounded-2xl bg-white p-4 text-sm text-ink shadow-sm">
          Thanks! Your payment is processing. This page updates once it clears.
        </p>
      ) : null}
      <div className="card p-5 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm text-ink-muted">Invoice</p>
            <h1 className="text-2xl font-semibold text-ink">{invoice.number}</h1>
            <p className="mt-1 text-sm text-ink-muted">
              {[invoice.contact?.full_name, invoice.job?.title, invoice.stage_label].filter(Boolean).join(" · ")}
            </p>
          </div>
          <StatusBadge status={overdue ? "overdue" : invoice.status} />
        </div>
        <dl className="mt-6 space-y-2 text-sm">
          <div className="flex justify-between">
            <dt className="text-ink-muted">Amount</dt>
            <dd className="text-ink">{money(invoice.amount_cents)}</dd>
          </div>
          {invoice.late_fee_cents ? (
            <div className="flex justify-between">
              <dt className="text-ink-muted">Late fee</dt>
              <dd className="text-ink">{money(invoice.late_fee_cents)}</dd>
            </div>
          ) : null}
          {invoice.paid_cents ? (
            <div className="flex justify-between">
              <dt className="text-ink-muted">Paid</dt>
              <dd className="text-ink">−{money(invoice.paid_cents)}</dd>
            </div>
          ) : null}
          <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-semibold">
            <dt className="text-ink">Balance due</dt>
            <dd className="text-ink">{money(invoice.balance_cents)}</dd>
          </div>
          {invoice.due_on ? (
            <div className="flex justify-between text-xs">
              <dt className="text-ink-muted">Due</dt>
              <dd className="text-ink-muted">{formatDate(invoice.due_on, ws)}</dd>
            </div>
          ) : null}
        </dl>
        <div className="mt-6">
          {invoice.status === "paid" ? (
            <p className="text-sm font-medium text-ink">
              Paid in full{invoice.paid_at ? ` on ${formatDate(invoice.paid_at, ws)}` : ""}. Thank you!
            </p>
          ) : canPay ? (
            <PayButton token={token} label={`Pay ${money(invoice.balance_cents)}`} demo={!stripeLive()} />
          ) : otherWays ? null : (
            <p className="text-sm text-ink-muted">Online payment isn&apos;t set up yet. Contact {ws.name} to pay.</p>
          )}
        </div>
        {otherWays ? (
          <section aria-labelledby="other-ways" className="mt-6 border-t border-slate-200 pt-5">
            <h2 id="other-ways" className="text-sm font-semibold text-ink">
              {canPay ? "Other ways to pay" : "How to pay"}
            </h2>
            {paymentOptions.instructions ? (
              <p className="mt-2 whitespace-pre-line text-sm text-ink-muted">{paymentOptions.instructions}</p>
            ) : null}
            {paymentOptions.link_url ? (
              <a
                href={paymentOptions.link_url}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="mt-3 inline-flex h-10 items-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-medium text-ink hover:bg-slate-50"
              >
                {paymentOptions.link_label ?? "Pay online"}
              </a>
            ) : null}
            <p className="mt-3 text-xs text-ink-muted">Please include invoice {invoice.number} with your payment.</p>
          </section>
        ) : null}
      </div>
    </PortalShell>
  );
}
