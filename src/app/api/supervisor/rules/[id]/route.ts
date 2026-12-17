import { z } from "zod";
import { fail, MANAGERS, ok, readJson, requireApi } from "@/lib/api/session";
import { db, logActivity } from "@/lib/supervisor/store";

const HHMM = z.string().regex(/^\d{1,2}:\d{2}$/);
const CONFIG: Record<string, z.ZodType> = {
  max_unanswered: z.object({ max: z.number().int().min(1).max(10) }),
  quiet_hours: z.object({ start: HHMM, end: HHMM }),
  circuit_breaker: z.object({
    threshold_pct: z.number().min(1).max(100),
    window_hours: z.number().int().min(1).max(168),
    min_runs: z.number().int().min(1).max(1000),
  }),
  book_without_asking: z.object({ working_hours_only: z.boolean() }),
};

const Body = z.object({ enabled: z.boolean().optional(), config: z.record(z.string(), z.unknown()).optional() });

/** Toggle a rule or change its settings ("Rules it follows", spec 9.4 item 5). */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireApi(MANAGERS);
  if (!auth.ok) return auth.response;
  const parsed = Body.safeParse(await readJson(req));
  if (!parsed.success) return fail("Invalid rule change");
  const { id } = await params;
  const { data: rule } = await db().from("supervisor_rules").select("key, label, config").eq("workspace_id", auth.workspaceId).eq("id", id).maybeSingle();
  if (!rule) return fail("Rule not found", 404);

  const patch: { enabled?: boolean; config?: never; updated_by_user_id: string } = { updated_by_user_id: auth.userId };
  if (parsed.data.enabled !== undefined) patch.enabled = parsed.data.enabled;
  if (parsed.data.config) {
    const schema = CONFIG[rule.key];
    if (!schema) return fail("This rule has no settings");
    const merged = { ...((rule.config as Record<string, unknown>) ?? {}), ...parsed.data.config };
    const c = schema.safeParse(merged);
    if (!c.success) return fail(c.error.issues[0]?.message ?? "Invalid settings");
    patch.config = c.data as never;
  }
  const { error } = await db().from("supervisor_rules").update(patch).eq("workspace_id", auth.workspaceId).eq("id", id);
  if (error) return fail(error.message, 500);
  await logActivity({
    workspaceId: auth.workspaceId,
    actorType: "user",
    userId: auth.userId,
    action: "supervisor.rule_changed",
    summary: parsed.data.enabled === undefined ? `Changed "${rule.label}"` : `${parsed.data.enabled ? "Turned on" : "Turned off"} "${rule.label}"`,
    entityType: "supervisor_rule",
    entityId: id,
  });
  return ok({ id });
}
