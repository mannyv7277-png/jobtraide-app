import { z } from "zod";
import { fail, MANAGERS, ok, readJson, requireApi, STAFF } from "@/lib/api/session";
import { db } from "@/lib/supervisor/store";
import { BLANK_GRAPH, createDraftWorkflow } from "@/lib/workflows/manage";
import { WorkflowGraph } from "@/lib/workflows/schema";

export async function GET() {
  const auth = await requireApi(STAFF);
  if (!auth.ok) return auth.response;
  const { data } = await db()
    .from("workflows")
    .select("id, name, description, status, trigger_type, version, created_by_ai, updated_at, owner_agent_id")
    .eq("workspace_id", auth.workspaceId)
    .neq("status", "archived")
    .order("updated_at", { ascending: false });
  return ok(data ?? []);
}

const Body = z.object({
  name: z.string().trim().min(1).max(80).default("New workflow"),
  description: z.string().max(300).optional(),
  graph: WorkflowGraph.optional(),
});

/** New draft workflow (blank, or from a graph). */
export async function POST(req: Request) {
  const auth = await requireApi(MANAGERS);
  if (!auth.ok) return auth.response;
  const parsed = Body.safeParse(await readJson(req));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid workflow");
  const id = await createDraftWorkflow(auth.workspaceId, {
    name: parsed.data.name,
    description: parsed.data.description,
    graph: parsed.data.graph ?? BLANK_GRAPH,
    userId: auth.userId,
  });
  return ok({ id }, 201);
}
