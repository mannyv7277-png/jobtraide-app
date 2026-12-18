import type { Metadata } from "next";
import { after } from "next/server";
import { PortalNotFound, PortalShell } from "@/components/portal/portal-shell";
import { QuoteDecision } from "@/components/portal/quote-decision";
import { StatusBadge } from "@/components/shared/status";
import { loadPortalQuote, markQuoteViewed } from "@/lib/portal";
import { formatDate, formatMoney } from "@/lib/tenant/format";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

/** Public quote view + accept/decline (spec 22, Phase 4). Reached only by the quote's token. */
export default async function PortalQuotePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const loaded = await loadPortalQuote(token);
  if (!loaded) return <PortalNotFound />;
  const { ws, quote } = loaded;
  after(() => markQuoteViewed(quote, ws));
  const money = (c: number | null | undefined) => formatMoney(c, ws);
  const status = quote.expired && quote.status !== "accepted" && quote.status !== "declined" ? "expired" : quote.status;

  return (
    <PortalShell ws={ws}>
      <div className="card p-5 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm text-ink-muted">{ws.quoteWord}</p>
            <h1 className="text-2xl font-semibold text-ink">{quote.number}</h1>
            {quote.contact ? (
              <p className="mt-1 text-sm text-ink-muted">
                For {quote.contact.full_name}
                {quote.contact.address_line1 ? ` · ${[quote.contact.address_line1, quote.contact.city].filter(Boolean).join(", ")}` : ""}
              </p>
            ) : null}
          </div>
          <StatusBadge status={status} />
        </div>

        <div className="mt-6 overflow-x-auto">
          <table className="w-full min-w-[420px] text-sm">
            <caption className="sr-only">{ws.quoteWord} line items</caption>
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-ink-muted">
                <th scope="col" className="py-2 pr-3 font-medium">Description</th>
                <th scope="col" className="py-2 pr-3 text-right font-medium">Qty</th>
                <th scope="col" className="py-2 text-right font-medium">Amount</th>
              </tr>
            </thead>
            <tbody>
              {quote.line_items.map((li, i) => (
                <tr key={i} className="border-b border-slate-100">
                  <td className="py-2.5 pr-3 text-ink">{li.description}</td>
                  <td className="py-2.5 pr-3 text-right text-ink-muted">
                    {li.qty ?? 1}
                    {li.unit ? ` ${li.unit}` : ""}
                  </td>
                  <td className="py-2.5 text-right text-ink">{money(li.total_cents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <dl className="ml-auto mt-4 max-w-xs space-y-1 text-sm">
          <div className="flex justify-between text-ink-muted">
            <dt>Subtotal</dt>
            <dd>{money(quote.subtotal_cents)}</dd>
          </div>
          {quote.discount_cents ? (
            <div className="flex justify-between text-ink-muted">
              <dt>Discount</dt>
              <dd>−{money(quote.discount_cents)}</dd>
            </div>
          ) : null}
          {quote.tax_cents ? (
            <div className="flex justify-between text-ink-muted">
              <dt>Tax</dt>
              <dd>{money(quote.tax_cents)}</dd>
            </div>
          ) : null}
          <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-semibold text-ink">
            <dt>Total</dt>
            <dd>{money(quote.total_cents)}</dd>
          </div>
        </dl>
        {quote.valid_until ? <p className="mt-4 text-xs text-ink-muted">Valid until {formatDate(quote.valid_until, ws)}</p> : null}
      </div>

      <div className="card mt-4 p-5 sm:p-8">
        {quote.status === "accepted" ? (
          <p className="text-sm text-ink">
            <span className="font-semibold">Accepted{quote.accepted_name ? ` by ${quote.accepted_name}` : ""}</span>
            {quote.decided_at ? ` on ${formatDate(quote.decided_at, ws)}` : ""}. Thank you! {ws.name} will be in touch to schedule the work.
          </p>
        ) : quote.status === "declined" ? (
          <p className="text-sm text-ink">You declined this {ws.quoteWord.toLowerCase()}. If you change your mind, contact {ws.name}.</p>
        ) : quote.decidable ? (
          <>
            <h2 className="mb-4 text-base font-semibold text-ink">Ready to go ahead?</h2>
            <QuoteDecision token={token} total={money(quote.total_cents)} word={ws.quoteWord} />
          </>
        ) : (
          <p className="text-sm text-ink">This {ws.quoteWord.toLowerCase()} has expired. Contact {ws.name} for an updated {ws.quoteWord.toLowerCase()}.</p>
        )}
      </div>
    </PortalShell>
  );
}
