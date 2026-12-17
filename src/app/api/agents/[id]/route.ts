import { fail, MANAGERS, ok, readJson, requireApi } from "@/lib/api/session";
import { AgentSettingsSchema } from "@/lib/agents/settings-schema";
import { db, logActivity } from "@/lib/supervisor/store";

/** Save agent settings (Screen 5). */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireApi(MANAGERS);
  if (!auth.ok) return auth.response;
  const parsed = AgentSettingsSchema.partial().safeParse(await readJson(req));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid settings");
  const { id } = await params;
  const { data, error } = await db().from("agents").update(parsed.data).eq("workspace_id", auth.workspaceId).eq("id", id).select("id, name").maybeSingle();
  if (error) return fail(error.message, 500);
  if (!data) return fail("Agent not found", 404);
  await logActivity({
    workspaceId: auth.workspaceId,
    actorType: "user",
    userId: auth.userId,
    action: "agent.updated",
    summary: `Updated ${data.name}`,
    entityType: "agent",
    entityId: id,
  });
  return ok(data);
}
