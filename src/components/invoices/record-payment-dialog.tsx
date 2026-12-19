"use client";
import { useActionState, useEffect, useState } from "react";
import { toast } from "sonner";
import { recordPayment } from "@/app/(dashboard)/invoices/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Field, Input, NativeSelect, Textarea } from "@/components/ui/input";
import { MANUAL_METHODS } from "@/lib/payment-options";

/** Record a check, cash, Zelle or bank transfer against an invoice. */
export function RecordPaymentDialog({
  invoiceId,
  invoiceNumber,
  balance,
  balanceLabel,
  currency,
  today,
}: {
  invoiceId: string;
  invoiceNumber: string;
  /** Balance due in major units, prefilled as the amount. */
  balance: string;
  balanceLabel: string;
  currency: string;
  today: string;
}) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(recordPayment, undefined);

  useEffect(() => {
    if (state?.ok) {
      toast.success(state.paid ? `Invoice ${invoiceNumber} is paid in full.` : `Payment recorded on invoice ${invoiceNumber}.`);
      setOpen(false);
    }
  }, [state, invoiceNumber]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          Record payment
        </Button>
      </DialogTrigger>
      <DialogContent
        title={`Record payment · ${invoiceNumber}`}
        description={`Balance due ${balanceLabel}. The invoice updates, reminders stop once it's paid, and the receipt automation runs if it's on.`}
      >
        <form action={action} className="space-y-4">
          <input type="hidden" name="invoice_id" value={invoiceId} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={`Amount received (${currency})`} htmlFor={`amount-${invoiceId}`}>
              <Input id={`amount-${invoiceId}`} name="amount" inputMode="decimal" defaultValue={balance} required />
            </Field>
            <Field label="Paid by" htmlFor={`method-${invoiceId}`}>
              <NativeSelect id={`method-${invoiceId}`} name="method" defaultValue="check" required>
                {MANUAL_METHODS.map((m) => (
                  <option key={m.key} value={m.key}>
                    {m.label}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Date received" htmlFor={`received-${invoiceId}`}>
              <Input id={`received-${invoiceId}`} name="received_on" type="date" defaultValue={today} max={today} required />
            </Field>
            <Field label="Reference (optional)" htmlFor={`ref-${invoiceId}`} hint="Check number or confirmation code">
              <Input id={`ref-${invoiceId}`} name="reference" maxLength={80} autoComplete="off" />
            </Field>
          </div>
          <Field label="Note (optional)" htmlFor={`note-${invoiceId}`}>
            <Textarea id={`note-${invoiceId}`} name="note" rows={2} maxLength={500} />
          </Field>
          {state?.error ? (
            <p role="alert" className="text-sm text-red-600">
              {state.error}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Record payment"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
