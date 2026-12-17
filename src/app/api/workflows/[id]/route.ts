import { z } from "zod";
import { fail, MANAGERS, ok, readJson, requireApi, STAFF } from "@/lib/api/session";
import { db, logActivity } from "@/lib/supervisor/store";
import { publishWorkflow, saveWorkflow } from "@/lib/workflows/manage";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireApi(STAFF);
  if (!auth.ok) return auth.response;
  const { id } = await params;
  const { data } = await db().from("workflows").select("*").eq("workspace_id", auth.workspaceId).eq("id", id).maybeSingle();
  if (!data) return fail("Workflow not found", 404);
  return ok(data);
}

const Body = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  description: z.string().max(300).nullable().optional(),
  owner_agent_key: z.string().nullable().optional(),
  graph: z.unknown().optional(),
  publish: z.boolean().optional(),
  status: z.enum(["paused", "archived"]).optional(),
});

/** Save (bumps the version), optionally publish (validated), or pause/archive. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireApi(MANAGERS);
  if (!auth.ok) return auth.response;
  const parsed = Body.safeParse(await readJson(req));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid request");
  const { id } = await params;
  const b = parsed.data;
  const saved = await saveWorkflow(auth.workspaceId, id, { name: b.name, description: b.description, graph: b.graph, ownerAgentKey: b.owner_agent_key });
  if (!saved.ok) return Response.json({ ok: false, error: saved.error, issues: saved.issues ?? [] }, { status: saved.status });
  if (b.publish) {
    const pub = await publishWorkflow(auth.workspaceId, id);
    if (!pub.ok) return Response.json({ ok: false, error: pub.error, issues: pub.issues ?? [] }, { status: pub.status });
  } else if (b.status) {
    await db().from("workflows").update({ status: b.status }).eq("workspace_id", auth.workspaceId).eq("id", id);
  }
  const { data: wf } = await db().from("workflows").select("name, status, version").eq("id", id).single();
  if (b.publish || b.status) {
    await logActivity({
      workspaceId: auth.workspaceId,
      actorType: "user",
      userId: auth.userId,
      action: b.publish ? "workflow.published" : `workflow.${b.status}`,
      summary: `${b.publish ? "Published" : b.status === "paused" ? "Paused" : "Archived"} workflow ${wf?.name ?? ""} (v${wf?.version ?? saved.version})`,
      entityType: "workflow",
      entityId: id,
    });
  }
  return ok({ id, status: wf?.status, version: wf?.version, issues: saved.issues });
}
