"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";

/** Friendly error page body; reports the error once (message + digest) for monitoring. */
export function ErrorView({ error, reset, title = "Something went wrong" }: { error: Error & { digest?: string }; reset: () => void; title?: string }) {
  useEffect(() => {
    void fetch("/api/client-errors", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: error.message, digest: error.digest, path: window.location.pathname }),
      keepalive: true,
    }).catch(() => undefined);
  }, [error]);
  return (
    <div role="alert" className="mx-auto my-16 max-w-md rounded-2xl bg-white p-6 text-center shadow-sm">
      <h1 className="text-lg font-semibold text-ink">{title}</h1>
      <p className="mt-2 text-sm text-ink-muted">The problem has been logged. Try again, and if it keeps happening, share this code with support.</p>
      {error.digest ? <p className="mt-3 font-mono text-xs text-ink-muted">{error.digest}</p> : null}
      <div className="mt-5 flex justify-center gap-2">
        <Button onClick={reset}>Try again</Button>
        <Button variant="outline" onClick={() => window.location.assign("/")}>
          Go home
        </Button>
      </div>
    </div>
  );
}
