"use client";
import { FlaskConical } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Textarea } from "@/components/ui/input";
import { api } from "@/lib/api/client";
import { cn } from "@/lib/utils";

type Kind = "missed_call" | "inbound_text" | "website_lead";

const OUTCOME: Record<string, string> = {
  executed: "The AI replied.",
  needs_approval: "The AI's reply is waiting for your OK.",
  queued_quiet_hours: "Quiet hours: the reply is queued for the morning.",
  blocked: "The Supervisor blocked the reply.",
};

/**
 * Mock mode only: try the intake flows (missed call, incoming text, website lead) without a real
 * phone number. Runs the same code the Twilio and website webhooks run.
 */
export function SimulatorButton() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<Kind>("missed_call");
  const [phone, setPhone] = useState("+1 415 555 0199");
  const [name, setName] = useState("Jamie Rivera");
  const [body, setBody] = useState("Hi, do you do kitchen remodels?");
  const [busy, start] = useTransition();

  const run = () =>
    start(async () => {
      const payload =
        kind === "missed_call"
          ? { kind, from: phone }
          : kind === "inbound_text"
            ? { kind, from: phone, body, channel: "sms" }
            : { kind, name, phone, message: body };
      const r = await api<{ threadId: string; optedOut?: boolean; result: { outcome?: string; outcomes?: { result: { outcome: string } }[] } | null }>(
        "/api/dev/simulate",
        "POST",
        payload,
      );
      if (!r) return;
      const outcome = r.result?.outcome ?? r.result?.outcomes?.find((o) => o.result)?.result.outcome;
      toast.success(r.optedOut ? "They opted out (STOP)." : (OUTCOME[outcome ?? ""] ?? "Done."));
      setOpen(false);
      router.push(`/enquiries?t=${r.threadId}`);
      router.refresh();
    });

  return (
    <>
      <Button size="sm" variant="outline" className="w-full" onClick={() => setOpen(true)}>
        <FlaskConical /> Simulate a customer
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title="Simulate a customer" description="Mock mode: nothing is really sent. Uses the same code as the live webhooks.">
          <div className="mb-4 flex gap-1 rounded-full bg-slate-100 p-1 text-sm">
            {(
              [
                ["missed_call", "Missed call"],
                ["inbound_text", "Incoming text"],
                ["website_lead", "Website lead"],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                onClick={() => setKind(k)}
                className={cn("flex-1 rounded-full px-3 py-1.5 font-medium", kind === k ? "bg-white shadow-sm" : "text-ink-muted")}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="space-y-3">
            {kind === "website_lead" ? (
              <Field label="Name" htmlFor="sim-name">
                <Input id="sim-name" value={name} onChange={(e) => setName(e.target.value)} />
              </Field>
            ) : null}
            <Field label="Their phone" htmlFor="sim-phone">
              <Input id="sim-phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </Field>
            {kind !== "missed_call" ? (
              <Field
                label={kind === "website_lead" ? "Form message" : "Their message"}
                htmlFor="sim-body"
                hint={kind === "inbound_text" ? "Try STOP to test opt-out." : undefined}
              >
                <Textarea id="sim-body" value={body} onChange={(e) => setBody(e.target.value)} rows={3} />
              </Field>
            ) : null}
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button onClick={run} disabled={busy}>
              {busy ? "Running…" : "Run"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
