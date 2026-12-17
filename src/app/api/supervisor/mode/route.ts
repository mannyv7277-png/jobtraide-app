import { z } from "zod";
import { fail, MANAGERS, ok, readJson, requireApi } from "@/lib/api/session";
import { db, logActivity, logDecision } from "@/lib/supervisor/store";

const Body = z.object({ mode: z.enum(["autopilot", "ask_before_sending", "paused"]) });
const LABEL = { autopilot: "Autopilot", ask_before_sending: "Ask before sending", paused: "Pause all" } as const;

/** Autopilot | Ask before sending | Pause all (spec 9.4). Pause all stops every agent send; inbound is still stored. */
export async function POST(req: Request) {
  const auth = await requireApi(MANAGERS);
  if (!auth.ok) return auth.response;
  const parsed = Body.safeParse(await readJson(req));
  if (!parsed.success) return fail("mode must be autopilot, ask_before_sending or paused");
  const { error } = await db().from("workspaces").update({ supervisor_mode: parsed.data.mode }).eq("id", auth.workspaceId);
  if (error) return fail(error.message, 500);
  await logActivity({
    workspaceId: auth.workspaceId,
    actorType: "user",
    userId: auth.userId,
    action: "supervisor.mode_changed",
    summary: `Supervisor set to ${LABEL[parsed.data.mode]}`,
  });
  await logDecision({
    workspaceId: auth.workspaceId,
    kind: parsed.data.mode === "paused" ? "paused_agent" : "resumed_agent",
    title: `Mode changed to ${LABEL[parsed.data.mode]}`,
    detail: "By a person",
  });
  return ok({ mode: parsed.data.mode });
}
