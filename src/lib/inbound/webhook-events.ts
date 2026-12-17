import "server-only";
import type { Json } from "@/types/database";
import { db } from "@/lib/supervisor/store";

/**
 * Idempotency for provider webhooks (spec 16): insert (provider, external_id) once. Returns the event
 * id, or null when this delivery was already received (a retry), so the caller can return 200 early.
 */
export async function claimWebhookEvent(provider: string, externalId: string | null, payload: unknown, workspaceId: string | null): Promise<string | null> {
  const { data, error } = await db()
    .from("webhook_events")
    .insert({ provider, external_id: externalId, payload: payload as NonNullable<Json>, workspace_id: workspaceId })
    .select("id")
    .single();
  if (error) {
    if (error.code === "23505") return null; // duplicate delivery
    throw new Error(`webhook_events insert failed: ${error.message}`);
  }
  return data.id;
}

export async function markWebhookProcessed(id: string, error?: string) {
  await db()
    .from("webhook_events")
    .update({ processed_at: new Date().toISOString(), error: error ?? null })
    .eq("id", id);
}

/** Forget a claimed delivery that failed, so the provider's retry is processed. */
export async function releaseWebhookEvent(id: string) {
  await db().from("webhook_events").delete().eq("id", id);
}
