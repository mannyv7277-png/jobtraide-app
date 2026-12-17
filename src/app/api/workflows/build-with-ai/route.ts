import { z } from "zod";
import { fail, MANAGERS, ok, readJson, requireApi } from "@/lib/api/session";
import { logActivity } from "@/lib/supervisor/store";
import { buildWorkflowWithAi } from "@/lib/workflows/build-ai";
import { agentKeys, createDraftWorkflow } from "@/lib/workflows/manage";

export const maxDuration = 120;

const Body = z.object({ prompt: z.string().trim().min(8, "Describe the automation in a sentence or two").max(2000) });

/** Build with AI: a validated draft workflow for review. Never auto-activates (spec 9.3). */
export async function POST(req: Request) {
  const auth = await requireApi(MANAGERS);
  if (!auth.ok) return auth.response;
  const parsed = Body.safeParse(await readJson(req));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid prompt");
  const keys = await agentKeys(auth.workspaceId);
  const draft = await buildWorkflowWithAi(auth.workspaceId, parsed.data.prompt, keys);
  const id = await createDraftWorkflow(auth.workspaceId, {
    name: draft.name,
    description: draft.description,
    graph: draft.graph,
    createdByAi: true,
    userId: auth.userId,
    ownerAgentKey: draft.ownerAgentKey,
  });
  await logActivity({
    workspaceId: auth.workspaceId,
    actorType: "user",
    userId: auth.userId,
    action: "workflow.built_with_ai",
    summary: `Drafted "${draft.name}" with Build with AI`,
    entityType: "workflow",
    entityId: id,
  });
  return ok({ id, name: draft.name, source: draft.source, issues: draft.issues }, 201);
}
