import { fail, MANAGERS, ok, readJson, requireApi } from "@/lib/api/session";
import { AgentSettingsSchema } from "@/lib/agents/settings-schema";
import { db, logActivity } from "@/lib/supervisor/store";

/** "+ New agent": a custom agent (key "custom") with its own name, instructions, tone and channels. */
export async function POST(req: Request) {
  const auth = await requireApi(MANAGERS);
  if (!auth.ok) return auth.response;
  const parsed = AgentSettingsSchema.safeParse(await readJson(req));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid agent");
  const { data: last } = await db()
    .from("agents")
    .select("position")
    .eq("workspace_id", auth.workspaceId)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();
  const { data, error } = await db()
    .from("agents")
    .insert({ ...parsed.data, workspace_id: auth.workspaceId, key: "custom", color: "slate", icon: "bot", position: (last?.position ?? 0) + 1 })
    .select("id, name")
    .single();
  if (error) return fail(error.code === "23505" ? "An agent with that name already exists" : error.message, error.code === "23505" ? 409 : 500);
  await logActivity({
    workspaceId: auth.workspaceId,
    actorType: "user",
    userId: auth.userId,
    action: "agent.created",
    summary: `Created ${data.name}`,
    entityType: "agent",
    entityId: data.id,
  });
  return ok(data, 201);
}
