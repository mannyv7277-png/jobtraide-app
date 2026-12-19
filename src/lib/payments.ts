import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { balanceCents, recordInvoicePayment } from "@/lib/integrations/stripe";
import { MANUAL_METHODS, methodLabel } from "@/lib/payment-options";
import { db } from "@/lib/supervisor/store";

/**
 * Record a payment that arrived outside the app (check, cash, Zelle, bank transfer, another card
 * processor). Goes through the same idempotent record_invoice_payment as Stripe, so the invoice
 * status, the receipt automation, notifications, reports and the QuickBooks sync all behave the same.
 * A person records it, not an agent, so it doesn't pass the Supervisor (DECISIONS #47).
 */
export const ManualPaymentSchema = z.object({
  invoice_id: z.uuid(),
  amount: z
    .string()
    .trim()
    .transform((v, ctx) => {
      const n = Number(v.replace(/[$,\s]/g, ""));
      if (!Number.isFinite(n) || n <= 0) {
        ctx.addIssue({ code: "custom", message: "Enter the amount received" });
        return 0;
      }
      return Math.round(n * 100);
    }),
  method: z.enum(MANUAL_METHODS.map((m) => m.key) as [string, ...string[]], { message: "Pick how it was paid" }),
  received_on: z.iso.date({ message: "Pick the date it was received" }),
  reference: z
    .string()
    .trim()
    .max(80, "Keep the reference under 80 characters")
    .optional()
    .transform((v) => v || null),
  note: z
    .string()
    .trim()
    .max(500, "Keep the note under 500 characters")
    .optional()
    .transform((v) => v || null),
});
export type ManualPaymentInput = z.output<typeof ManualPaymentSchema>;

export async function recordManualPayment(args: {
  workspaceId: string;
  userId: string | null;
  today: string;
  input: ManualPaymentInput;
}): Promise<{ ok: true; paymentId: string; status: string } | { ok: false; error: string }> {
  const { input } = args;
  if (input.received_on > args.today) return { ok: false, error: "The date received can't be in the future." };
  const { data: inv } = await db()
    .from("invoices")
    .select("id, number, status, amount_cents, late_fee_cents, paid_cents")
    .eq("workspace_id", args.workspaceId)
    .eq("id", input.invoice_id)
    .maybeSingle();
  if (!inv) return { ok: false, error: "Invoice not found." };
  if (inv.status === "draft") return { ok: false, error: "Send the invoice before recording a payment." };
  if (inv.status === "void") return { ok: false, error: "This invoice is void." };
  const due = balanceCents(inv);
  if (due <= 0) return { ok: false, error: "This invoice is already paid." };
  if (input.amount > due) return { ok: false, error: "That's more than the balance due. Record the balance, or check the amount." };

  const paymentId = await recordInvoicePayment({
    workspaceId: args.workspaceId,
    invoiceId: inv.id,
    amountCents: input.amount,
    method: input.method,
    externalId: `manual:${randomUUID()}`,
    receivedAt: new Date(`${input.received_on}T12:00:00Z`).toISOString(),
    source: [methodLabel(input.method), input.reference].filter(Boolean).join(" "),
  });
  if (!paymentId) return { ok: false, error: "Couldn't record the payment." };
  await db()
    .from("payments")
    .update({ reference: input.reference, note: input.note, recorded_by: args.userId })
    .eq("id", paymentId)
    .eq("workspace_id", args.workspaceId);
  const { data: after } = await db().from("invoices").select("status").eq("id", inv.id).single();
  return { ok: true, paymentId, status: after?.status ?? inv.status };
}
