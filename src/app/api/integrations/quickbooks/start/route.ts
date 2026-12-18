import { MANAGERS, requireApi } from "@/lib/api/session";
import { makeState } from "@/lib/integrations/oauth-state";
import { qboAuthUrl, qboConfigured } from "@/lib/integrations/quickbooks";

export const runtime = "nodejs";

/** Starts QuickBooks Online OAuth for the signed-in owner/admin's workspace. */
export async function GET(req: Request) {
  const back = new URL("/integrations", req.url);
  const auth = await requireApi(MANAGERS);
  if (!auth.ok) return Response.redirect(new URL("/login", req.url), 303);
  if (!qboConfigured()) {
    back.searchParams.set("quickbooks", "not_configured");
    return Response.redirect(back, 303);
  }
  return Response.redirect(qboAuthUrl(makeState(auth.workspaceId, auth.userId)), 303);
}
