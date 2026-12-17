import { MANAGERS, requireApi } from "@/lib/api/session";
import { connectCalendar, readState } from "@/lib/integrations/google-calendar";
import { logActivity } from "@/lib/supervisor/store";

export const runtime = "nodejs";

/** Google OAuth redirect: checks the signed state against the session, then stores the refresh token. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const back = new URL("/integrations", req.url);
  const auth = await requireApi(MANAGERS);
  const state = readState(url.searchParams.get("state") ?? "");
  const code = url.searchParams.get("code");
  if (!auth.ok || !state || state.workspaceId !== auth.workspaceId || state.userId !== auth.userId || !code) {
    back.searchParams.set("google", url.searchParams.get("error") ? "denied" : "invalid");
    return Response.redirect(back, 303);
  }
  try {
    await connectCalendar(auth.workspaceId, code);
    await logActivity({
      workspaceId: auth.workspaceId,
      actorType: "user",
      userId: auth.userId,
      action: "integration.connected",
      summary: "Connected Google Calendar",
    });
    back.searchParams.set("google", "connected");
  } catch {
    back.searchParams.set("google", "error");
  }
  return Response.redirect(back, 303);
}
