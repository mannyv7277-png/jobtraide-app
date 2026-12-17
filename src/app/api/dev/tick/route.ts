import { z } from "zod";
import { fail, MANAGERS, ok, readJson, requireApi } from "@/lib/api/session";
import { integrationsMode } from "@/lib/channels";
import { resumeDueRuns } from "@/inngest/handlers";
import { runScheduledAutomations, SCHEDULED_JOBS, type ScheduledJobKey } from "@/lib/jobs/scheduled";

const Body = z.object({ only: z.string().optional() });

/**
 * Mock mode only: run this workspace's scheduled automations now (as if it were their hour) and wake
 * any runs that are due, so weather checks and reminders can be tried without waiting for the clock.
 */
export async function POST(req: Request) {
  if (integrationsMode() !== "mock") return fail("Only available in mock mode", 404);
  const auth = await requireApi(MANAGERS);
  if (!auth.ok) return auth.response;
  const parsed = Body.safeParse(await readJson(req));
  if (!parsed.success) return fail("Invalid request");
  const only = parsed.data.only && parsed.data.only in SCHEDULED_JOBS ? (parsed.data.only as ScheduledJobKey) : undefined;
  const scheduled = await runScheduledAutomations(new Date(), { workspaceId: auth.workspaceId, only, force: true });
  const resumed = await resumeDueRuns();
  return ok({ scheduled, resumed });
}
