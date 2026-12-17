import { fail, ok, requireApi, STAFF } from "@/lib/api/session";
import { ensureAutomationWorkflow } from "@/lib/workflows/manage";

/** "Open" on an automation card: its workflow, created from the template if it predates Phase 3. */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireApi(STAFF);
  if (!auth.ok) return auth.response;
  const { id } = await params;
  const workflowId = await ensureAutomationWorkflow(auth.workspaceId, id, auth.userId);
  if (!workflowId) return fail("This automation has no workflow", 404);
  return ok({ workflowId });
}
