import { MANAGERS, requireApi } from "@/lib/api/session";
import { authUrl, googleConfigured, makeState } from "@/lib/integrations/google-calendar";

export const runtime = "nodejs";

/** Starts Google Calendar OAuth for the signed-in owner/admin's workspace (spec 15.4). */
export async function GET(req: Request) {
  const back = new URL("/integrations", req.url);
  const auth = await requireApi(MANAGERS);
  if (!auth.ok) return Response.redirect(new URL("/login", req.url), 303);
  if (!googleConfigured()) {
    back.searchParams.set("google", "not_configured");
    return Response.redirect(back, 303);
  }
  return Response.redirect(authUrl(makeState(auth.workspaceId, auth.userId)), 303);
}
