import "server-only";
import { getSession } from "@/lib/tenant/server";
import type { MemberRole } from "@/lib/tenant/types";

export function ok<T>(data: T, status = 200) {
  return Response.json({ ok: true, data }, { status });
}

export function fail(error: string, status = 400) {
  return Response.json({ ok: false, error }, { status });
}

export const MANAGERS: MemberRole[] = ["owner", "admin"];
export const STAFF: MemberRole[] = ["owner", "admin", "office"];

/**
 * Session auth for dashboard API routes (spec 16): the user's active workspace and role come from the
 * session (membership checked under RLS), never from the request body.
 */
export async function requireApi(roles: MemberRole[]) {
  const session = await getSession();
  if (!session?.workspace) return { ok: false as const, response: fail("Not signed in", 401) };
  if (!session.role || !roles.includes(session.role)) return { ok: false as const, response: fail("You don't have permission to do that", 403) };
  return { ok: true as const, workspaceId: session.workspace.id, userId: session.user.id, role: session.role, session };
}

export async function readJson(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    return {};
  }
}
