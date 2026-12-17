"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";

/** Opens Stripe Checkout (live) or records a demo payment (mock mode). */
export function PayButton({ token, label, demo }: { token: string; label: string; demo: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function pay() {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/portal/invoice/${token}/pay`, { method: "POST" });
    const json = (await res.json().catch(() => ({}))) as { ok?: boolean; url?: string; error?: string };
    if (!res.ok || !json.ok) {
      setBusy(false);
      return setError(json.error ?? "Payment couldn't be started. Try again.");
    }
    if (json.url) {
      window.location.assign(json.url);
      return;
    }
    router.replace(`/portal/invoice/${token}?paid=1`);
    router.refresh();
  }
  return (
    <div>
      <Button variant="brand" size="lg" className="w-full sm:w-auto" onClick={pay} disabled={busy}>
        {busy ? "Opening…" : label}
      </Button>
      {demo ? <p className="mt-2 text-xs text-ink-muted">Demo mode: this records a test payment. No card is charged.</p> : null}
      {error ? (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {error}
        </p>
      ) : null}
    </div>
  );
}
