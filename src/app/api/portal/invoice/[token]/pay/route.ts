import { randomUUID } from "node:crypto";
import { integrationsMode } from "@/lib/channels";
import { createCheckoutSession, recordInvoicePayment, stripeConfig, stripeLive } from "@/lib/integrations/stripe";
import { canChargeConnected } from "@/lib/integrations/stripe-connect";
import { loadPortalInvoice } from "@/lib/portal";
import { loadWorkspace } from "@/lib/supervisor/store";

export const runtime = "nodejs";

/**
 * Public: start paying an invoice by its token. Live mode returns a fresh Stripe Checkout URL; the
 * webhook records the payment. Mock mode (never in live mode) records a demo payment directly.
 */
export async function POST(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const loaded = await loadPortalInvoice(token);
  if (!loaded) return Response.json({ ok: false, error: "This invoice link isn't valid." }, { status: 404 });
  const { invoice, ws } = loaded;
  if (invoice.balance_cents <= 0) return Response.json({ ok: false, error: "This invoice is already paid." }, { status: 409 });

  if (stripeLive()) {
    const full = await loadWorkspace(ws.id);
    if (!full) return Response.json({ ok: false, error: "Not found" }, { status: 404 });
    if (!(await canChargeConnected(full.id, stripeConfig(full))))
      return Response.json({ ok: false, error: "Online payment isn't set up yet." }, { status: 503 });
    try {
      const url = await createCheckoutSession(
        { ...full, custom_domain: ws.custom_domain },
        { ...invoice, public_token: invoice.public_token!, contactEmail: invoice.contact?.email ?? null },
      );
      return Response.json({ ok: true, url });
    } catch (e) {
      console.error("[stripe] checkout failed", e);
      return Response.json({ ok: false, error: "Payment couldn't be started. Try again shortly." }, { status: 502 });
    }
  }
  if (integrationsMode() === "live") return Response.json({ ok: false, error: "Online payment isn't set up yet." }, { status: 503 });

  await recordInvoicePayment({
    workspaceId: ws.id,
    invoiceId: invoice.id,
    amountCents: invoice.balance_cents,
    method: "card",
    externalId: `mock:${randomUUID()}`,
    source: "demo checkout",
  });
  return Response.json({ ok: true });
}
