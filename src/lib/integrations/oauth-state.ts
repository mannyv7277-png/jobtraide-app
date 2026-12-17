import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

// OAuth state: workspace + user, signed so the callback can't be forged.
function sign(v: string) {
  return createHmac("sha256", process.env.APP_ENCRYPTION_KEY ?? "dev-only")
    .update(v)
    .digest("base64url");
}
export function makeState(workspaceId: string, userId: string): string {
  const v = `${workspaceId}.${userId}.${Date.now()}`;
  return `${Buffer.from(v).toString("base64url")}.${sign(v)}`;
}
export function readState(state: string): { workspaceId: string; userId: string } | null {
  const [b64, mac] = state.split(".");
  if (!b64 || !mac) return null;
  const v = Buffer.from(b64, "base64url").toString();
  const expected = Buffer.from(sign(v));
  const given = Buffer.from(mac);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  const [workspaceId, userId, ts] = v.split(".");
  if (!workspaceId || !userId || Date.now() - Number(ts) > 15 * 60_000) return null;
  return { workspaceId, userId };
}
