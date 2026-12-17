import "server-only";
import { executeGuardedAction } from "./index";
import { db } from "./store";
import type { GuardContext, GuardedAction, GuardResult } from "./types";

interface StoredGuard {
  action: GuardedAction;
  ctx: GuardContext;
}

/**
 * Send a message that quiet hours deferred. The guard runs again from step 1 with the stored
 * action and context, so Pause all, opt-outs and takeovers that happened overnight still apply.
 */
export async function sendQueuedMessage(messageId: string, now = new Date()): Promise<GuardResult | null> {
  const { data: m } = await db().from("messages").select("workspace_id, status, scheduled_for, provider_meta").eq("id", messageId).maybeSingle();
  if (!m || m.status !== "queued") return null;
  if (m.scheduled_for && new Date(m.scheduled_for).getTime() > now.getTime() + 60_000) return null; // not due yet
  const stored = (m.provider_meta as { guard?: StoredGuard } | null)?.guard;
  if (!stored?.action || stored.ctx?.workspaceId !== m.workspace_id) {
    await db().from("messages").update({ status: "failed", error: "Queued message has no stored action" }).eq("id", messageId);
    return null;
  }
  return executeGuardedAction({ ...stored.action, messageId } as GuardedAction, { ...stored.ctx, now });
}

/** Safety net (cron): send every queued message whose time has come. */
export async function flushDueMessages(now = new Date(), limit = 100): Promise<number> {
  const { data } = await db()
    .from("messages")
    .select("id")
    .eq("status", "queued")
    .not("scheduled_for", "is", null)
    .lte("scheduled_for", now.toISOString())
    .limit(limit);
  let sent = 0;
  for (const row of data ?? []) {
    const r = await sendQueuedMessage(row.id, now);
    if (r?.outcome === "executed") sent++;
  }
  return sent;
}
