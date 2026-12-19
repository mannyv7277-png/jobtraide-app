"use server";
import { revalidatePath } from "next/cache";
import { ManualPaymentSchema, recordManualPayment } from "@/lib/payments";
import { workspaceToday } from "@/lib/tenant/format";
import { canEditMoney, requireWorkspace } from "@/lib/tenant/server";

export type RecordPaymentState = { error?: string; ok?: boolean; paid?: boolean } | undefined;

/** Record payment: a check, cash, Zelle or bank transfer received for an invoice. */
export async function recordPayment(_: RecordPaymentState, form: FormData): Promise<RecordPaymentState> {
  const { workspace, role, user } = await requireWorkspace();
  if (!canEditMoney(role)) return { error: "Your role can't record payments." };
  const parsed = ManualPaymentSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form." };
  const r = await recordManualPayment({
    workspaceId: workspace.id,
    userId: user.id,
    today: workspaceToday(workspace.timezone),
    input: parsed.data,
  });
  if (!r.ok) return { error: r.error };
  revalidatePath("/invoices");
  revalidatePath("/finance");
  return { ok: true, paid: r.status === "paid" };
}
