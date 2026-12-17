import { z } from "zod";
import { fail, MANAGERS, ok, readJson, requireApi } from "@/lib/api/session";
import { db, logActivity } from "@/lib/supervisor/store";

const Body = z.object({ enabled: z.boolean() });

/** Switch an automation on or off (spec 9.3). Off also cancels its waiting runs. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireApi(MANAGERS);
  if (!auth.ok) return auth.response;
  const parsed = Body.safeParse(await readJson(req));
  if (!parsed.success) return fail("enabled must be true or false");
  const { id } = await params;
  const { data: a } = await db()
    .from("automations")
    .update({ enabled: parsed.data.enabled })
    .eq("workspace_id", auth.workspaceId)
    .eq("id", id)
    .select("id, name, enabled")
    .maybeSingle();
  if (!a) return fail("Automation not found", 404);
  let cancelled = 0;
  if (!a.enabled) {
    const { data } = await db()
      .from("workflow_runs")
      .update({ status: "cancelled", finished_at: new Date().toISOString(), resume_at: null, error: "Automation switched off" })
      .eq("workspace_id", auth.workspaceId)
      .eq("automation_id", a.id)
      .eq("is_dry_run", false)
      .in("status", ["queued", "waiting", "needs_approval"])
      .select("id");
    cancelled = data?.length ?? 0;
  }
  await logActivity({
    workspaceId: auth.workspaceId,
    actorType: "user",
    userId: auth.userId,
    action: a.enabled ? "automation.enabled" : "automation.disabled",
    summary: `${a.enabled ? "Turned on" : "Turned off"} ${a.name}${cancelled ? ` (stopped ${cancelled} waiting run${cancelled === 1 ? "" : "s"})` : ""}`,
    entityType: "automation",
    entityId: a.id,
  });
  return ok({ id: a.id, enabled: a.enabled, cancelled });
}
