"use client";
import { Check, Copy, RefreshCw } from "lucide-react";
import { useActionState, useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  connectQuickBooksDemoAction,
  connectStripeDemoAction,
  disconnectStripeAction,
  updatePaymentOptions,
  disconnectGoogleCalendar,
  disconnectQuickBooksAction,
  syncQuickBooksAction,
  updateStripeAccount,
  rotateGoogleLeadsKey,
  rotateLeadKey,
  updateEmail,
  updateMetaPage,
  updateTwilio,
  updateWeatherLocation,
  type IntegrationState,
} from "@/app/(dashboard)/integrations/actions";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/input";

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

/** Connect with Stripe (live: Stripe-hosted onboarding; mock: a demo account) and Disconnect. */
export function StripeConnectActions({ state, live, disabled }: { state: "none" | "pending" | "active" | "demo"; live: boolean; disabled: boolean }) {
  const [pending, start] = useTransition();
  const linkClass = `inline-flex h-8 items-center rounded-xl px-3 text-sm font-medium hover:opacity-90 ${disabled ? "pointer-events-none opacity-50" : ""}`;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {state === "none" ? (
        live ? (
          <a href="/api/integrations/stripe/start" aria-disabled={disabled} className={`${linkClass} bg-brand-primary text-brand-primary-foreground`}>
            Connect with Stripe
          </a>
        ) : (
          <Button
            type="button"
            size="sm"
            disabled={disabled || pending}
            onClick={() =>
              start(async () => {
                const r = await connectStripeDemoAction();
                if (r?.error) toast.error(r.error);
                else toast.success("Stripe connected (demo)");
              })
            }
          >
            Connect with Stripe (demo)
          </Button>
        )
      ) : null}
      {state === "pending" && live ? (
        <a href="/api/integrations/stripe/start" aria-disabled={disabled} className={`${linkClass} bg-brand-primary text-brand-primary-foreground`}>
          Finish Stripe setup
        </a>
      ) : null}
      {state === "active" ? (
        <a href="https://dashboard.stripe.com" target="_blank" rel="noopener noreferrer" className={`${linkClass} border border-slate-200 bg-white text-ink`}>
          Open Stripe dashboard
        </a>
      ) : null}
      {state !== "none" ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || pending}
          onClick={() =>
            start(async () => {
              const r = await disconnectStripeAction();
              if (r?.error) toast.error(r.error);
              else toast.success("Stripe disconnected");
            })
          }
        >
          Disconnect
        </Button>
      ) : null}
    </div>
  );
}

export function PaymentOptionsForm({ values, disabled }: { values: { instructions: string; link_url: string; link_label: string }; disabled: boolean }) {
  const [state, action, pending] = useActionState(updatePaymentOptions, undefined);
  useSavedToast(state);
  return (
    <form action={action} className="space-y-3">
      <fieldset disabled={disabled} className="space-y-3">
        <Field
          label="Payment instructions"
          htmlFor="pay_instructions"
          hint="Shown on every invoice. For example: checks payable to…, Zelle to…, bank details for transfers."
        >
          <Textarea id="pay_instructions" name="instructions" rows={4} maxLength={1000} defaultValue={values.instructions} />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Outside payment link (optional)" htmlFor="pay_link_url" hint="Your Square, PayPal or bank payment page">
            <Input id="pay_link_url" name="link_url" type="url" placeholder="https://…" defaultValue={values.link_url} />
          </Field>
          <Field label="Button label" htmlFor="pay_link_label">
            <Input id="pay_link_label" name="link_label" maxLength={40} placeholder="Pay with PayPal" defaultValue={values.link_label} />
          </Field>
        </div>
        <Button type="submit" variant="outline" size="sm" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </Button>
      </fieldset>
    </form>
  );
}

export function StripeAccountForm({ accountId, disabled }: { accountId: string; disabled: boolean }) {
  const [state, action, pending] = useActionState(updateStripeAccount, undefined);
  useSavedToast(state);
  return (
    <form action={action} className="flex items-end gap-2">
      <fieldset disabled={disabled} className="flex flex-1 items-end gap-2">
        <div className="flex-1">
          <Field label="Connected account ID" htmlFor="account_id">
            <Input id="account_id" name="account_id" defaultValue={accountId} placeholder="acct_…" />
          </Field>
        </div>
        <Button type="submit" variant="outline" size="sm" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </Button>
      </fieldset>
    </form>
  );
}

export function QuickBooksActions({ connected, live, disabled }: { connected: boolean; live: boolean; disabled: boolean }) {
  const [pending, start] = useTransition();
  if (!connected)
    return live ? (
      <a
        href="/api/integrations/quickbooks/start"
        aria-disabled={disabled}
        className={`inline-flex h-8 items-center rounded-xl bg-brand-primary px-3 text-sm font-medium text-brand-primary-foreground hover:opacity-90 ${disabled ? "pointer-events-none opacity-50" : ""}`}
      >
        Connect QuickBooks
      </a>
    ) : (
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={disabled || pending}
        onClick={() =>
          start(async () => {
            const r = await connectQuickBooksDemoAction();
            if (r?.error) toast.error(r.error);
            else toast.success("QuickBooks connected (demo)");
          })
        }
      >
        Connect (demo)
      </Button>
    );
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        type="button"
        size="sm"
        disabled={disabled || pending}
        onClick={() =>
          start(async () => {
            const r = await syncQuickBooksAction();
            if (r?.error) toast.error(r.error);
            else toast.success(`Synced ${r?.invoices ?? 0} invoices and ${r?.payments ?? 0} payments`);
          })
        }
      >
        <RefreshCw /> {pending ? "Syncing…" : "Sync now"}
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={disabled || pending}
        onClick={() =>
          start(async () => {
            if (!window.confirm("Disconnect QuickBooks? Invoices and payments will stop syncing.")) return;
            const r = await disconnectQuickBooksAction();
            if (r?.error) toast.error(r.error);
            else toast.success("QuickBooks disconnected");
          })
        }
      >
        Disconnect
      </Button>
    </div>
  );
}
