"use client";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { acceptInvite } from "../../actions";

export function InviteForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState(acceptInvite, undefined);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="token" value={token} />
      <Field label="Your name" htmlFor="full_name">
        <Input id="full_name" name="full_name" required />
      </Field>
      <Field label="Choose a password" htmlFor="password" hint="At least 8 characters.">
        <Input id="password" name="password" type="password" minLength={8} required autoComplete="new-password" />
      </Field>
      {state?.error ? <p className="text-sm text-red-600">{state.error}</p> : null}
      <Button type="submit" className="w-full" disabled={pending}>
        Accept invite
      </Button>
    </form>
  );
}
