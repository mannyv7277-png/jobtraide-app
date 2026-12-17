"use client";
import { useActionState, useEffect } from "react";
import { toast } from "sonner";
import { updateCompany } from "@/app/(dashboard)/settings/actions";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";

const TIMEZONES = ["America/Los_Angeles", "America/Phoenix", "America/Denver", "America/Chicago", "America/New_York", "America/Anchorage", "Pacific/Honolulu"];

export function CompanyForm({
  values,
  meta,
  disabled,
}: {
  values: Record<"name" | "owner_display_name" | "currency" | "locale" | "timezone" | "center_zip" | "quiet_start" | "quiet_end", string> & {
    radius_miles: number;
  };
  meta: { slug: string; customDomain: string | null; preset: string };
  disabled: boolean;
}) {
  const [state, action, pending] = useActionState(updateCompany, undefined);
  useEffect(() => {
    if (state?.ok) toast.success("Saved");
  }, [state]);
  return (
    <form action={action}>
      <fieldset disabled={disabled} className="grid gap-5 lg:grid-cols-2">
        <Card className="space-y-4">
          <CardTitle>Company</CardTitle>
          <Field label="Company name" htmlFor="name">
            <Input id="name" name="name" defaultValue={values.name} required />
          </Field>
          <Field label="Owner name used in hand-offs" htmlFor="owner_display_name" hint='Agents say "I&apos;ll pass this to …"'>
            <Input id="owner_display_name" name="owner_display_name" defaultValue={values.owner_display_name} />
          </Field>
          <dl className="grid grid-cols-2 gap-3 rounded-2xl bg-slate-50 p-3 text-xs">
            <div>
              <dt className="text-ink-muted">Trade preset</dt>
              <dd className="font-medium">{meta.preset}</dd>
            </div>
            <div>
              <dt className="text-ink-muted">Workspace URL slug</dt>
              <dd className="font-medium">{meta.slug}</dd>
            </div>
            <div className="col-span-2">
              <dt className="text-ink-muted">Custom domain</dt>
              <dd className="font-medium">{meta.customDomain ?? "Not set (Phase 4)"}</dd>
            </div>
          </dl>
        </Card>
        <Card className="space-y-4">
          <CardTitle>Locale & service area</CardTitle>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Currency" htmlFor="currency">
              <Input id="currency" name="currency" defaultValue={values.currency} maxLength={3} required />
            </Field>
            <Field label="Locale" htmlFor="locale">
              <Input id="locale" name="locale" defaultValue={values.locale} required />
            </Field>
          </div>
          <Field label="Timezone" htmlFor="timezone">
            <Input id="timezone" name="timezone" defaultValue={values.timezone} list="tz-list" required />
            <datalist id="tz-list">
              {TIMEZONES.map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Center ZIP" htmlFor="center_zip">
              <Input id="center_zip" name="center_zip" defaultValue={values.center_zip} inputMode="numeric" />
            </Field>
            <Field label="Radius (miles)" htmlFor="radius_miles">
              <Input id="radius_miles" name="radius_miles" type="number" defaultValue={values.radius_miles} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Quiet hours start" htmlFor="quiet_start">
              <Input id="quiet_start" name="quiet_start" type="time" defaultValue={values.quiet_start} />
            </Field>
            <Field label="Quiet hours end" htmlFor="quiet_end">
              <Input id="quiet_end" name="quiet_end" type="time" defaultValue={values.quiet_end} />
            </Field>
          </div>
        </Card>
        <div className="flex items-center justify-end gap-3 lg:col-span-2">
          {state?.error ? <p className="text-sm text-red-600">{state.error}</p> : null}
          {disabled ? <p className="text-sm text-ink-muted">Only owners and admins can change settings.</p> : null}
          <Button type="submit" disabled={pending}>
            Save
          </Button>
        </div>
      </fieldset>
    </form>
  );
}
