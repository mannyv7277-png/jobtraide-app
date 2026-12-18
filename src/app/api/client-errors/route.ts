import { z } from "zod";
import { reportError } from "@/lib/monitoring/report";

export const runtime = "nodejs";

const Body = z.object({ message: z.string().max(500), digest: z.string().max(100).optional(), path: z.string().max(300).optional() });

/** Error boundaries report what the user saw (message + digest only). */
export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return new Response(null, { status: 204 });
  await reportError({ source: "client", ...parsed.data, path: parsed.data.path?.split("?")[0] });
  return new Response(null, { status: 204 });
}
