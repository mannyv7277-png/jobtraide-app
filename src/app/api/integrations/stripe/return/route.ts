import { MANAGERS, requireApi } from "@/lib/api/session";
import { refreshConnectStatus } from "@/lib/integrations/stripe-connect";
import { logActivity } from "@/lib/supervisor/store";

export const runtime = "nodejs";

/** Back from Stripe onboarding: re-read the account's status and say whether it can take payments. */
export async function GET(req: Request) {
  const origin = new URL(req.url).origin;
  const back = new URL("/integrations", origin);
  const auth = await requireApi(MANAGERS);
  if (!auth.ok) return Response.redirect(new URL("/login", origin), 303);
  try {
    const status = await refreshConnectStatus(auth.workspaceId);
    if (status === "active") {
      await logActivity({
        workspaceId: auth.workspaceId,
        actorType: "user",
        userId: auth.userId,
        action: "integration.connected",
        summary: "Connected Stripe: invoices are paid into the company's own Stripe account",
      });
    }
    back.searchParams.set("stripe", status === "active" ? "connected" : "pending");
  } catch (e) {
    console.error("[stripe] connect return failed", e);
    back.searchParams.set("stripe", "error");
  }
  return Response.redirect(back, 303);
}
