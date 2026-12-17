import { MANAGERS, requireApi } from "@/lib/api/session";
import { readState } from "@/lib/integrations/oauth-state";
import { connectQuickBooks } from "@/lib/integrations/quickbooks";
import { logActivity } from "@/lib/supervisor/store";

export const runtime = "nodejs";

/** Intuit redirect: checks the signed state against the session, then stores the company and token. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const back = new URL("/integrations", req.url);
  const auth = await requireApi(MANAGERS);
  const state = readState(url.searchParams.get("state") ?? "");
  const code = url.searchParams.get("code");
  const realmId = url.searchParams.get("realmId");
  if (!auth.ok || !state || state.workspaceId !== auth.workspaceId || state.userId !== auth.userId || !code || !realmId) {
    back.searchParams.set("quickbooks", "invalid");
    return Response.redirect(back, 303);
  }
  try {
    await connectQuickBooks(auth.workspaceId, code, realmId);
    await logActivity({ workspaceId: auth.workspaceId, actorType: "user", userId: auth.userId, action: "integration.connected", summary: "Connected QuickBooks Online" });
    back.searchParams.set("quickbooks", "connected");
  } catch {
    back.searchParams.set("quickbooks", "error");
  }
  return Response.redirect(back, 303);
}
