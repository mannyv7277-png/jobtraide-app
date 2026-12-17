"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, logActivity } from "@/lib/supervisor/store";
import { requireWorkspace } from "@/lib/tenant/server";
import { term } from "@/lib/tenant/terminology";

async function staff() {
  const s = await requireWorkspace();
  if (!["owner", "admin", "office"].includes(s.role)) throw new Error("You don't have permission to do that");
  return s;
}

/** Stage dropdown / Mark won / Mark lost in the inbox details column. */
export async function setEnquiryStage(enquiryId: string, stageKey: string) {
  const s = await staff();
  const ws = s.workspace;
  const { data: stage } = await db().from("pipeline_stages").select("id, label, is_won, is_lost").eq("workspace_id", ws.id).eq("key", stageKey).maybeSingle();
  if (!stage) return { ok: false as const, error: "Unknown stage" };
  const now = new Date().toISOString();
  const { error } = await db()
    .from("enquiries")
    .update({ stage_id: stage.id, won_at: stage.is_won ? now : null, lost_at: stage.is_lost ? now : null })
    .eq("workspace_id", ws.id)
    .eq("id", enquiryId);
  if (error) return { ok: false as const, error: error.message };
  await db().from("threads").update({ status_label: stage.label }).eq("workspace_id", ws.id).eq("enquiry_id", enquiryId);
  await logActivity({
    workspaceId: ws.id,
    actorType: "user",
    userId: s.user.id,
    action: "enquiry.stage_changed",
    summary: `Moved an enquiry to ${stage.label}`,
    entityType: "enquiry",
    entityId: enquiryId,
  });
  revalidatePath("/enquiries");
  return { ok: true as const };
}

const BookSchema = z.object({
  contactId: z.uuid(),
  enquiryId: z.uuid().nullable(),
  startsAt: z.iso.datetime({ offset: true }),
  minutes: z.number().int().min(15).max(480),
});

/** "Book {site_visit}" quick action (a person booking, not an agent: no guard needed). */
export async function bookVisit(input: z.infer<typeof BookSchema>) {
  const s = await staff();
  const p = BookSchema.safeParse(input);
  if (!p.success) return { ok: false as const, error: "Pick a date and time" };
  const ws = s.workspace;
  const starts = new Date(p.data.startsAt);
  const { data: c } = await db().from("contacts").select("full_name").eq("workspace_id", ws.id).eq("id", p.data.contactId).maybeSingle();
  if (!c) return { ok: false as const, error: "Contact not found" };
  const { error } = await db()
    .from("appointments")
    .insert({
      workspace_id: ws.id,
      contact_id: p.data.contactId,
      enquiry_id: p.data.enquiryId,
      kind: "site_visit",
      title: `${term(ws.terminology, "site_visit")} · ${c.full_name ?? "Customer"}`,
      starts_at: starts.toISOString(),
      ends_at: new Date(starts.getTime() + p.data.minutes * 60_000).toISOString(),
      assigned_user_id: s.user.id,
    });
  if (error) return { ok: false as const, error: error.message };
  if (p.data.enquiryId) await setEnquiryStage(p.data.enquiryId, "site_visit_booked");
  revalidatePath("/enquiries");
  return { ok: true as const };
}
