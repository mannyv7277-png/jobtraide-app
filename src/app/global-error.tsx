"use client";

import { useEffect } from "react";

/** Last-resort boundary when the root layout itself fails. Plain styles: the app CSS may not load. */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    void fetch("/api/client-errors", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: error.message, digest: error.digest, path: window.location.pathname }),
      keepalive: true,
    }).catch(() => undefined);
  }, [error]);
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", background: "#f8fafc", margin: 0 }}>
        <div role="alert" style={{ maxWidth: 420, margin: "80px auto", padding: 24, background: "#fff", borderRadius: 16, textAlign: "center" }}>
          <h1 style={{ fontSize: 18, margin: 0 }}>Something went wrong</h1>
          <p style={{ color: "#64748b", fontSize: 14 }}>The problem has been logged. Please try again.</p>
          {error.digest ? <p style={{ fontFamily: "monospace", fontSize: 12, color: "#64748b" }}>{error.digest}</p> : null}
          <button onClick={reset} style={{ marginTop: 12, padding: "8px 16px", borderRadius: 999, border: 0, background: "#0f172a", color: "#fff", cursor: "pointer" }}>
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}
