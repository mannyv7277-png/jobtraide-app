import "server-only";
import { inngest, inngestEnabled } from "./client";
import type { AppEventName, AppEvents } from "./events";

/**
 * Send an event to Inngest, or run its handler inline when Inngest isn't configured (local mock
 * mode, tests). Inline runs are awaited, so callers on a hot path (webhooks) wrap this in after().
 */
export async function emit<N extends AppEventName>(name: N, data: AppEvents[N]): Promise<unknown> {
  if (inngestEnabled()) {
    await inngest.send({ name, data });
    return { sent: true };
  }
  const { handlers } = await import("./handlers");
  const handler = handlers[name] as (d: AppEvents[N]) => Promise<unknown>;
  try {
    return await handler(data);
  } catch (e) {
    console.error(`[jobs] ${name} failed inline`, e);
    return { error: e instanceof Error ? e.message : String(e) };
  }
}
