"use client";
import { useActionState, useEffect, useState } from "react";
import { toast } from "sonner";
import { recordWin } from "@/app/(dashboard)/overview/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Field, Input, NativeSelect, Textarea } from "@/components/ui/input";
import type { Division } from "@/config/trade-presets/types";
import { createClient } from "@/lib/supabase/client";

export function RecordWinDialog({
  divisions,
  currency,
  today,
  children,
}: {
  divisions: Division[];
  currency: string;
  today: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(recordWin, undefined);
  const [query, setQuery] = useState("");
  const [options, setOptions] = useState<{ id: string; full_name: string | null }[]>([]);
  const [contactId, setContactId] = useState("");

  useEffect(() => {
    if (state?.ok) {
      toast.success("Win recorded. Charts updated.");
      setOpen(false);
      setContactId("");
      setQuery("");
    }
  }, [state]);

  useEffect(() => {
    if (query.trim().length < 2 || contactId) return setOptions([]);
    const t = setTimeout(async () => {
      const supabase = createClient();
      const { data } = await supabase
        .from("contacts")
        .select("id, full_name")
        .ilike("full_name", `%${query.trim().replace(/[%_]/g, "")}%`)
        .limit(6);
      setOptions(data ?? []);
    }, 150);
    return () => clearTimeout(t);
  }, [query, contactId]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent title="Record a win" description="Adds the job and updates your charts.">
        <form action={action} className="space-y-4">
          <input type="hidden" name="contact_id" value={contactId} />
          <Field label="Client" htmlFor="client" hint={contactId ? undefined : "Pick an existing client or type a new name."}>
            <div className="relative">
              <Input
                id="client"
                name="new_client_name"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setContactId("");
                }}
                autoComplete="off"
                required
              />
              {options.length ? (
                <ul className="absolute z-10 mt-1 w-full overflow-hidden rounded-xl border border-slate-100 bg-white shadow-lg">
                  {options.map((o) => (
                    <li key={o.id}>
                      <button
                        type="button"
                        className="w-full px-3 py-2 text-left text-sm hover:bg-slate-50"
                        onClick={() => {
                          setContactId(o.id);
                          setQuery(o.full_name ?? "");
                          setOptions([]);
                        }}
                      >
                        {o.full_name}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </Field>
          <Field label="Job title" htmlFor="job_title">
            <Input id="job_title" name="job_title" required placeholder="Rear kitchen extension" />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Division" htmlFor="division_key">
              <NativeSelect id="division_key" name="division_key" defaultValue="">
                <option value="">—</option>
                {divisions.map((d) => (
                  <option key={d.key} value={d.key}>
                    {d.label}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label={`Contract value (${currency})`} htmlFor="value">
              <Input id="value" name="value" type="number" min="1" step="1" inputMode="decimal" required />
            </Field>
          </div>
          <Field label="Won on" htmlFor="won_on">
            <Input id="won_on" name="won_on" type="date" defaultValue={today} max={today} required />
          </Field>
          <Field label="Note" htmlFor="note">
            <Textarea id="note" name="note" rows={2} />
          </Field>
          {state?.error ? <p className="text-sm text-red-600">{state.error}</p> : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Record win"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
