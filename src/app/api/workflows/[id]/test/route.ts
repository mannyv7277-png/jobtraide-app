import { z } from "zod";
import { fail, ok, readJson, requireApi, STAFF } from "@/lib/api/session";
import { db } from "@/lib/supervisor/store";
import { saveWorkflow } from "@/lib/workflows/manage";
import { dryRunWorkflow } from "@/lib/workflows/executor";
import { samplePayload } from "@/lib/workflows/samples";

export const maxDuration = 60;

const Body = z.object({
  sample: z.string().default("default"),
  contact_id: z.uuid().optional(),
  graph: z.unknown().optional(),
});

/** Test workflow (spec 9.6): dry run of the current draft. No sends, no calendar writes. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireApi(STAFF);
  if (!auth.ok) return auth.response;
  const parsed = Body.safeParse(await readJson(req));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid test");
  const { id } = await params;
  const { data: wf } = await db().from("workflows").select("id, trigger_type").eq("workspace_id", auth.workspaceId).eq("id", id).maybeSingle();
  if (!wf) return fail("Workflow not found", 404);
  // Unsaved edits are saved first so the test runs what's on screen (owner/admin only).
  if (parsed.data.graph !== undefined && (auth.role === "owner" || auth.role === "admin")) {
    const saved = await saveWorkflow(auth.workspaceId, id, { graph: parsed.data.graph });
    if (!saved.ok) return Response.json({ ok: false, error: saved.error, issues: saved.issues ?? [] }, { status: saved.status });
  }
  const { payload, sample } = await samplePayload(auth.workspaceId, wf.trigger_type, parsed.data.contact_id);
  const result = await dryRunWorkflow({ workspaceId: auth.workspaceId, workflowId: id, payload, sample });
  return ok(result);
}
