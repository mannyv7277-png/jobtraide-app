"use client";

import { Check, Link2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

/** Copies a client-facing link (quote or payment link). */
export function CopyLink({ url, label = "Copy link" }: { url: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(url);
          setDone(true);
          toast.success("Link copied");
          setTimeout(() => setDone(false), 1500);
        } catch {
          toast.error("Couldn't copy. Long-press the link to copy it.");
        }
      }}
      className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-medium text-brand-primary hover:bg-brand-primary/10"
      aria-label={`${label}: ${url}`}
    >
      {done ? <Check className="size-3.5" /> : <Link2 className="size-3.5" />}
      {label}
    </button>
  );
}
