import { z } from "zod";
import { fail, ok, readJson, requireApi, STAFF } from "@/lib/api/session";
import { db, logActivity } from "@/lib/supervisor/store";
import { fireTrigger } from "@/lib/workflows/hooks";

const Body = z.object({
  source: z.enum(["google", "facebook", "yelp", "houzz", "other"]).default("google"),
  author_name: z.string().trim().max(120).optional(),
  rating: z.number().int().min(1).max(5),
  body: z.string().trim().max(5000).optional(),
  contact_id: z.uuid().optional(),
  job_id: z.uuid().optional(),
  external_id: z.string().max(200).optional(),
});

/**
 * Add a review (manual import until review-site APIs are connected). Starts review_reply_drafts, which
 * drafts a reply for your OK; nothing is posted publicly by the app.
 */
export async function POST(req: Request) {
  const auth = await requireApi(STAFF);
  if (!auth.ok) return auth.response;
  const parsed = Body.safeParse(await readJson(req));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid review");
  const r = parsed.data;
  const { data, error } = await db()
    .from("reviews")
    .insert({
      workspace_id: auth.workspaceId,
      source: r.source,
      author_name: r.author_name ?? null,
      rating: r.rating,
      body: r.body ?? null,
      contact_id: r.contact_id ?? null,
      job_id: r.job_id ?? null,
      external_id: r.external_id ?? null,
    })
    .select("id")
    .single();
  if (error) return fail(error.code === "23505" ? "That review was already added" : "Couldn't save the review", error.code === "23505" ? 409 : 500);
  await logActivity({
    workspaceId: auth.workspaceId,
    actorType: "user",
    userId: auth.userId,
    action: "review.added",
    summary: `Added a ${r.rating}-star ${r.source} review${r.author_name ? ` from ${r.author_name}` : ""}`,
    entityType: "review",
    entityId: data.id,
  });
  await fireTrigger(auth.workspaceId, "review_received", { reviewId: data.id, contactId: r.contact_id, jobId: r.job_id }, `review:${data.id}`);
  return ok({ id: data.id }, 201);
}
