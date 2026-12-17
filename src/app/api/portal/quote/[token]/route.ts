import { DecisionSchema, decidePortalQuote } from "@/lib/portal";

export const runtime = "nodejs";

/** Public: the client accepts (typed name) or declines a quote by its token. */
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ ok: false, error: "Body must be JSON" }, { status: 400 });
  }
  const parsed = DecisionSchema.safeParse(body);
  if (!parsed.success) return Response.json({ ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  const r = await decidePortalQuote(token, parsed.data);
  return Response.json(r, { status: r.ok ? 200 : 409 });
}
