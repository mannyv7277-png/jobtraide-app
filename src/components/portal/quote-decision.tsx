"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/input";

/** Accept (typed name as signature) or decline (optional reason) a quote from the portal. */
export function QuoteDecision({ token, total, word }: { token: string; total: string; word: string }) {
  const w = word.toLowerCase();
  const router = useRouter();
  const [mode, setMode] = useState<"idle" | "accept" | "decline">("idle");
  const [name, setName] = useState("");
  const [agree, setAgree] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(body: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/portal/quote/${token}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    setBusy(false);
    if (!res.ok || !json.ok) return setError(json.error ?? "Something went wrong. Try again.");
    router.refresh();
  }

  if (mode === "accept")
    return (
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void submit({ decision: "accept", name });
        }}
      >
        <Field label="Your full name" htmlFor="accept-name">
          <Input id="accept-name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} />
        </Field>
        <label className="flex items-start gap-2 text-sm text-ink">
          <input type="checkbox" className="mt-0.5" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
          <span>
            I accept this {w} for {total} and agree to go ahead with the work.
          </span>
        </label>
        {error ? <p role="alert" className="text-sm text-red-600">{error}</p> : null}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="brand" size="lg" disabled={busy || !agree || name.trim().length < 2}>
            {busy ? "Saving…" : `Accept ${w}`}
          </Button>
          <Button type="button" variant="ghost" size="lg" onClick={() => setMode("idle")}>
            Back
          </Button>
        </div>
      </form>
    );

  if (mode === "decline")
    return (
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void submit({ decision: "decline", reason });
        }}
      >
        <Field label="Anything we should know? (optional)" htmlFor="decline-reason">
          <Textarea id="decline-reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={1000} />
        </Field>
        {error ? <p role="alert" className="text-sm text-red-600">{error}</p> : null}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="outline" size="lg" disabled={busy}>
            {busy ? "Saving…" : `Decline ${w}`}
          </Button>
          <Button type="button" variant="ghost" size="lg" onClick={() => setMode("idle")}>
            Back
          </Button>
        </div>
      </form>
    );

  return (
    <div className="flex flex-col gap-2 sm:flex-row">
      <Button variant="brand" size="lg" onClick={() => setMode("accept")}>
        Accept {w}
      </Button>
      <Button variant="outline" size="lg" onClick={() => setMode("decline")}>
        Decline
      </Button>
    </div>
  );
}
