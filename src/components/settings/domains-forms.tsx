"use client";

import { useActionState, useEffect, useTransition } from "react";
import { toast } from "sonner";
import {
  checkCustomDomain,
  checkEmailDomain,
  removeCustomDomainAction,
  removeEmailDomainAction,
  saveCustomDomain,
  saveEmailDomain,
  type SettingsState,
} from "@/app/(dashboard)/settings/actions";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";

function useToast(state: SettingsState, msg: string) {
  useEffect(() => {
    if (state?.ok) toast.success(msg);
    if (state?.error) toast.error(state.error);
  }, [state, msg]);
}

export function DomainInput({ kind, value, disabled }: { kind: "custom" | "email"; value: string; disabled: boolean }) {
  const [state, action, pending] = useActionState(kind === "custom" ? saveCustomDomain : saveEmailDomain, undefined);
  useToast(state, "Saved. Add the DNS records below, then press Check.");
  const id = `${kind}-domain`;
  return (
    <form action={action} className="flex flex-col gap-2 sm:flex-row sm:items-end">
      <fieldset disabled={disabled} className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-end">
        <div className="flex-1">
          <Field label={kind === "custom" ? "Your app address" : "Your email domain"} htmlFor={id}>
            <Input id={id} name="domain" defaultValue={value} placeholder={kind === "custom" ? "crm.yourcompany.com" : "yourcompany.com"} autoCapitalize="none" spellCheck={false} />
          </Field>
        </div>
        <Button type="submit" variant="outline" size="sm" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </Button>
      </fieldset>
    </form>
  );
}

export function DomainButtons({ kind, canCheck, canRemove, disabled }: { kind: "custom" | "email"; canCheck: boolean; canRemove: boolean; disabled: boolean }) {
  const [pending, start] = useTransition();
  const check = kind === "custom" ? checkCustomDomain : checkEmailDomain;
  const remove = kind === "custom" ? removeCustomDomainAction : removeEmailDomainAction;
  return (
    <div className="flex flex-wrap gap-2">
      {canCheck ? (
        <Button
          type="button"
          size="sm"
          disabled={disabled || pending}
          onClick={() =>
            start(async () => {
              const r = await check();
              if (r?.error) toast.error(r.error);
              else toast.success("Verified");
            })
          }
        >
          {pending ? "Checking…" : "Check DNS"}
        </Button>
      ) : null}
      {canRemove ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || pending}
          onClick={() =>
            start(async () => {
              if (!window.confirm(kind === "custom" ? "Remove your custom address? The platform address keeps working." : "Remove this email domain?")) return;
              const r = await remove();
              if (r?.error) toast.error(r.error);
              else toast.success("Removed");
            })
          }
        >
          Remove
        </Button>
      ) : null}
    </div>
  );
}
