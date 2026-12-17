"use client";
import { Check, Copy, RefreshCw } from "lucide-react";
import { useActionState, useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  disconnectGoogleCalendar,
  rotateGoogleLeadsKey,
  rotateLeadKey,
  updateEmail,
  updateMetaPage,
  updateTwilio,
  updateWeatherLocation,
  type IntegrationState,
} from "@/app/(dashboard)/integrations/actions";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";

function useSavedToast(state: IntegrationState) {
  useEffect(() => {
    if (state?.ok) toast.success("Saved");
    if (state?.error) toast.error(state.error);
  }, [state]);
}

export function CopyField({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div>
      <p className="mb-1 text-xs font-medium text-ink-muted">{label}</p>
      <div className="flex items-center gap-2">
        <code className="min-w-0 flex-1 truncate rounded-xl bg-slate-50 px-3 py-2 text-xs">{value}</code>
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={`Copy ${label}`}
          onClick={async () => {
            await navigator.clipboard.writeText(value);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? <Check /> : <Copy />}
        </Button>
      </div>
    </div>
  );
}

export function TwilioForm({
  values,
  disabled,
}: {
  values: { phone_number: string; whatsapp_sender: string; forward_to: string; messaging_service_sid: string };
  disabled: boolean;
}) {
  const [state, action, pending] = useActionState(updateTwilio, undefined);
  useSavedToast(state);
  return (
    <form action={action}>
      <fieldset disabled={disabled} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Business number" htmlFor="phone_number" hint="Inbound calls and texts to this number land here">
            <Input id="phone_number" name="phone_number" defaultValue={values.phone_number} placeholder="+1 555 010 0000" />
          </Field>
          <Field label="WhatsApp sender" htmlFor="whatsapp_sender">
            <Input id="whatsapp_sender" name="whatsapp_sender" defaultValue={values.whatsapp_sender} placeholder="Same as number, if enabled" />
          </Field>
          <Field label="Forward calls to" htmlFor="forward_to" hint="Unanswered calls trigger the missed-call text-back">
            <Input id="forward_to" name="forward_to" defaultValue={values.forward_to} placeholder="Owner's mobile" />
          </Field>
          <Field label="Messaging service SID (optional)" htmlFor="messaging_service_sid">
            <Input id="messaging_service_sid" name="messaging_service_sid" defaultValue={values.messaging_service_sid} placeholder="MG…" />
          </Field>
        </div>
        <Button type="submit" variant="brand" size="sm" disabled={pending}>
          {pending ? "Saving…" : "Save numbers"}
        </Button>
      </fieldset>
    </form>
  );
}

export function EmailForm({ values, disabled }: { values: { from_name: string; from_address: string; reply_to: string }; disabled: boolean }) {
  const [state, action, pending] = useActionState(updateEmail, undefined);
  useSavedToast(state);
  return (
    <form action={action}>
      <fieldset disabled={disabled} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="From name" htmlFor="from_name">
            <Input id="from_name" name="from_name" defaultValue={values.from_name} />
          </Field>
          <Field label="From address" htmlFor="from_address">
            <Input id="from_address" name="from_address" type="email" defaultValue={values.from_address} />
          </Field>
          <Field label="Reply-to" htmlFor="reply_to">
            <Input id="reply_to" name="reply_to" type="email" defaultValue={values.reply_to} />
          </Field>
        </div>
        <Button type="submit" variant="brand" size="sm" disabled={pending}>
          {pending ? "Saving…" : "Save sender"}
        </Button>
      </fieldset>
    </form>
  );
}

export function RotateLeadKey({ disabled, kind = "website" }: { disabled: boolean; kind?: "website" | "google" }) {
  const [pending, start] = useTransition();
  const rotate = kind === "google" ? rotateGoogleLeadsKey : rotateLeadKey;
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={disabled || pending}
      onClick={() =>
        start(async () => {
          if (!window.confirm("Issue a new key? Forms using the old key will stop sending leads.")) return;
          const res = await rotate();
          if (res?.error) toast.error(res.error);
          else toast.success("New lead key issued");
        })
      }
    >
      <RefreshCw /> New key
    </Button>
  );
}

export function WeatherForm({ values, disabled }: { values: { lat: string; lon: string; location_label: string }; disabled: boolean }) {
  const [state, action, pending] = useActionState(updateWeatherLocation, undefined);
  useSavedToast(state);
  return (
    <form action={action}>
      <fieldset disabled={disabled} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Place name" htmlFor="location_label">
            <Input id="location_label" name="location_label" defaultValue={values.location_label} placeholder="Main service area" />
          </Field>
          <Field label="Latitude" htmlFor="lat">
            <Input id="lat" name="lat" inputMode="decimal" defaultValue={values.lat} />
          </Field>
          <Field label="Longitude" htmlFor="lon">
            <Input id="lon" name="lon" inputMode="decimal" defaultValue={values.lon} />
          </Field>
        </div>
        <Button type="submit" variant="brand" size="sm" disabled={pending}>
          {pending ? "Saving…" : "Save location"}
        </Button>
      </fieldset>
    </form>
  );
}

export function MetaPageForm({ pageId, disabled }: { pageId: string; disabled: boolean }) {
  const [state, action, pending] = useActionState(updateMetaPage, undefined);
  useSavedToast(state);
  return (
    <form action={action} className="flex items-end gap-2">
      <fieldset disabled={disabled} className="flex flex-1 items-end gap-2">
        <div className="flex-1">
          <Field label="Facebook page ID" htmlFor="page_id">
            <Input id="page_id" name="page_id" defaultValue={pageId} inputMode="numeric" />
          </Field>
        </div>
        <Button type="submit" variant="outline" size="sm" disabled={pending}>
          {pending ? "Saving…" : "Save page"}
        </Button>
      </fieldset>
    </form>
  );
}

export function DisconnectGoogle({ disabled }: { disabled: boolean }) {
  const [pending, start] = useTransition();
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={disabled || pending}
      onClick={() =>
        start(async () => {
          if (!window.confirm("Disconnect Google Calendar? New bookings will stop syncing.")) return;
          const res = await disconnectGoogleCalendar();
          if (res?.error) toast.error(res.error);
          else toast.success("Google Calendar disconnected");
        })
      }
    >
      Disconnect
    </Button>
  );
}
