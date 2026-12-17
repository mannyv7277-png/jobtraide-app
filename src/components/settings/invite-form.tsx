"use client";
import { useActionState } from "react";
import { createInvite } from "@/app/(dashboard)/settings/actions";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";

export function InviteForm() {
  const [state, action, pending] = useActionState(createInvite, undefined);
  const url = state?.inviteUrl && typeof window !== "undefined" ? `${window.location.origin}${state.inviteUrl}` : state?.inviteUrl;
  return (
    <form action={action} className="mt-4 space-y-2">
      <div className="flex flex-wrap gap-2">
        <Input name="email" type="email" placeholder="name@company.com" required className="min-w-56 flex-1" aria-label="Email" />
        <NativeSelect name="role" defaultValue="office" className="w-36" aria-label="Role">
          <option value="admin">Admin</option>
          <option value="office">Office</option>
          <option value="field">Field</option>
          <option value="viewer">Viewer</option>
        </NativeSelect>
        <Button type="submit" disabled={pending}>
          Create invite
        </Button>
      </div>
      {state?.error ? <p className="text-sm text-red-600">{state.error}</p> : null}
      {url ? (
        <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">
          Invite created. Share this link (valid 7 days): <code className="break-all">{url}</code>
        </p>
      ) : null}
    </form>
  );
}
