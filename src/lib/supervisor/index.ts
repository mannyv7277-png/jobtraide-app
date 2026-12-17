import "server-only";
import { supabaseGuardDeps } from "./deps";
import { runGuard } from "./guard";
import type { GuardContext, GuardedAction, GuardResult } from "./types";

/**
 * Spec 13: the single entry point for every outbound message and state-changing action initiated by
 * an agent, workflow or automation.
 */
export async function executeGuardedAction(action: GuardedAction, ctx: GuardContext): Promise<GuardResult> {
  return runGuard(action, ctx, supabaseGuardDeps());
}

export type { GuardContext, GuardedAction, GuardResult } from "./types";
