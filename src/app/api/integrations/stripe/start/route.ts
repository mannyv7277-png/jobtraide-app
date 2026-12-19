import { MANAGERS, requireApi } from "@/lib/api/session";
import { stripeLive } from "@/lib/integrations/stripe";
import { ensureConnectedAccount, onboardingLink } from "@/lib/integrations/stripe-connect";
import { logActivity } from "@/lib/supervisor/store";

export const runtime = "nodejs";

/**
 * Connect with Stripe: creates the workspace's connected account on first use, then sends the
 * owner/admin to Stripe-hosted onboarding. Also the refresh URL Stripe uses when a link has expired.
 */
export async function GET(req: Request) {
  const origin = new URL(req.url).origin;
  const back = new URL("/integrations", origin);
  const auth = await requireApi(MANAGERS);
  if (!auth.ok) return Response.redirect(new URL("/login", origin), 303);
  if (!stripeLive()) {
    back.searchParams.set("stripe", "not_configured");
    return Response.redirect(back, 303);
  }
  try {
    const accountId = await ensureConnectedAccount(auth.workspaceId, auth.session.user.email);
    const url = await onboardingLink(accountId, origin);
    await logActivity({
      workspaceId: auth.workspaceId,
      actorType: "user",
      userId: auth.userId,
      action: "integration.stripe_onboarding",
      summary: "Started Stripe onboarding",
    });
    return Response.redirect(url, 303);
  } catch (e) {
    console.error("[stripe] connect start failed", e);
    back.searchParams.set("stripe", "error");
    return Response.redirect(back, 303);
  }
}
