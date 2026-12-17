"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { canEditMoney, requireWorkspace } from "@/lib/tenant/server";

const RecordWinSchema = z.object({
  contact_id: z.uuid().optional().or(z.literal("")),
  new_client_name: z.string().trim().max(120).optional(),
  job_title: z.string().trim().min(1, "Add a job title").max(160),
  division_key: z.string().trim().max(80).optional(),
  value: z.coerce.number().positive("Enter the contract value").max(100_000_000),
  won_on: z.iso.date(),
  note: z.string().trim().max(1000).optional(),
});

export type RecordWinState = { error?: string; ok?: boolean } | undefined;

/** "Record a win": creates the client if needed, a job with won_at, the win row, and an activity entry. */
export async function recordWin(_: RecordWinState, form: FormData): Promise<RecordWinState> {
  const { workspace, role, user } = await requireWorkspace();
  if (!canEditMoney(role)) return { error: "Your role can't record wins." };
  const parsed = RecordWinSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form." };
  const d = parsed.data;
  const supabase = await createClient();
  const valueCents = Math.round(d.value * 100);
  const division = d.division_key && workspace.divisions.some((x) => x.key === d.division_key) ? d.division_key : null;

  let contactId = d.contact_id || null;
  if (!contactId) {
    if (!d.new_client_name) return { error: "Pick a client or enter a new client name." };
    const { data, error } = await supabase
      .from("contacts")
      .insert({ workspace_id: workspace.id, full_name: d.new_client_name, type: "client", division_key: division })
      .select("id")
      .single();
    if (error) return { error: "Couldn't create the client." };
    contactId = data.id;
  } else {
    await supabase.from("contacts").update({ type: "client" }).eq("id", contactId).eq("workspace_id", workspace.id).eq("type", "lead");
  }

  const wonAt = new Date(`${d.won_on}T12:00:00Z`).toISOString();
  const { data: job, error: jobErr } = await supabase
    .from("jobs")
    .insert({
      workspace_id: workspace.id,
      contact_id: contactId,
      title: d.job_title,
      division_key: division,
      contract_value_cents: valueCents,
      won_at: wonAt,
      status: "scheduled",
    })
    .select("id")
    .single();
  if (jobErr) return { error: "Couldn't create the job." };

  const { error: winErr } = await supabase.from("wins").insert({
    workspace_id: workspace.id,
    job_id: job.id,
    contact_id: contactId,
    division_key: division,
    value_cents: valueCents,
    won_on: d.won_on,
    note: d.note || null,
    recorded_by_user_id: user.id,
  });
  if (winErr) return { error: "Couldn't record the win." };

  await supabase.from("activity_logs").insert({
    workspace_id: workspace.id,
    actor_type: "user",
    actor_user_id: user.id,
    action: "win.recorded",
    summary: `Recorded a win · ${d.job_title}`,
    entity_type: "job",
    entity_id: job.id,
    metadata: { value_cents: valueCents, division_key: division },
  });

  revalidatePath("/overview");
  return { ok: true };
}
