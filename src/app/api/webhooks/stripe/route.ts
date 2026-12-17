import { claimWebhookEvent, markWebhookProcessed, releaseWebhookEvent } from "@/lib/inbound/webhook-events";
import { handleStripeEvent, verifyStripeEvent } from "@/lib/integrations/stripe";

export const runtime = "nodejs";

/**
 * Stripe webhook (spec 16): signed with STRIPE_WEBHOOK_SECRET. A paid Checkout Session records the
 * payment against its invoice (status → paid / partially paid) and fires the receipt automation.
 * Deliveries are claimed once by event id; the payment itself is also unique per payment intent.
 */
export async function POST(req: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return new Response("STRIPE_WEBHOOK_SECRET is not set", { status: 503 });
  const raw = await req.text();
  let event;
  try {
    event = verifyStripeEvent(raw, req.headers.get("stripe-signature"), secret);
  } catch {
    return new Response("Bad signature", { status: 400 });
  }
  const workspaceId = (event.data.object as { metadata?: Record<string, string> | null }).metadata?.workspace_id ?? null;
  const claimId = await claimWebhookEvent("stripe", event.id, event, workspaceId);
  if (!claimId) return Response.json({ ok: true, duplicate: true });
  try {
    const result = await handleStripeEvent(event);
    await markWebhookProcessed(claimId);
    return Response.json({ ok: true, result });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error("[stripe] webhook failed", message);
    // Release the claim and return 500 so Stripe retries; the payment insert is idempotent.
    await releaseWebhookEvent(claimId);
    return Response.json({ ok: false, error: message }, { status: 500 });
  }
}
