import { z } from "zod";
import { emit } from "@/inngest/emit";
import { inngestEnabled } from "@/inngest/client";
import { fail, MANAGERS, ok, readJson, requireApi } from "@/lib/api/session";
import { decideApproval } from "@/lib/supervisor/approvals";

const Body = z.object({ decision: z.enum(["approve", "decline"]), edited_body: z.string().max(4000).optional(), note: z.string().max(1000).optional() });

/** Approve executes the stored payload exactly once; decline cancels it (spec 13.4). */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireApi(MANAGERS);
  if (!auth.ok) return auth.response;
  const parsed = Body.safeParse(await readJson(req));
  if (!parsed.success) return fail("decision must be approve or decline");
  const { id } = await params;

  const decided = await decideApproval({
    workspaceId: auth.workspaceId,
    approvalId: id,
    userId: auth.userId,
    decision: parsed.data.decision,
    editedBody: parsed.data.edited_body,
    note: parsed.data.note,
  });
  if (!decided.ok) return fail(decided.error, decided.status ? 409 : 404);

  // With Inngest this queues approval.execute; without it, it runs now and we return the outcome.
  // Declines are emitted too, so a workflow waiting on this approval moves on right away.
  const execution: unknown = await emit("approval/decided", {
    workspaceId: auth.workspaceId,
    approvalId: id,
    decision: decided.status === "approved" ? "approve" : "decline",
  });
  return ok({ status: decided.status, execution, queued: decided.status === "approved" && inngestEnabled() });
}
