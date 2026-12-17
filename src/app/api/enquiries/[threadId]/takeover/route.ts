import { z } from "zod";
import { fail, ok, readJson, requireApi, STAFF } from "@/lib/api/session";
import { db, logActivity } from "@/lib/supervisor/store";

const Body = z.object({ ai_enabled: z.boolean() });

/** Take over (AI stops on this thread) or hand back to the AI. */
export async function POST(req: Request, { params }: { params: Promise<{ threadId: string }> }) {
  const auth = await requireApi(STAFF);
  if (!auth.ok) return auth.response;
  const parsed = Body.safeParse(await readJson(req));
  if (!parsed.success) return fail("ai_enabled must be true or false");
  const { threadId } = await params;
  const aiOn = parsed.data.ai_enabled;
  const { data, error } = await db()
    .from("threads")
    .update(
      aiOn
        ? { ai_enabled: true, takeover_by_user_id: null, needs_human: false, unanswered_outbound_count: 0 }
        : { ai_enabled: false, takeover_by_user_id: auth.userId },
    )
    .eq("workspace_id", auth.workspaceId)
    .eq("id", threadId)
    .select("id")
    .maybeSingle();
  if (error) return fail(error.message, 500);
  if (!data) return fail("Conversation not found", 404);
  await logActivity({
    workspaceId: auth.workspaceId,
    actorType: "user",
    userId: auth.userId,
    action: aiOn ? "thread.handed_back" : "thread.taken_over",
    summary: aiOn ? "Handed a conversation back to the AI" : "Took over a conversation",
    entityType: "thread",
    entityId: threadId,
  });
  return ok({ ai_enabled: aiOn });
}
