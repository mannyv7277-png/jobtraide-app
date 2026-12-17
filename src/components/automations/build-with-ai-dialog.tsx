"use client";
import { Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { api } from "@/lib/api/client";

const EXAMPLES = [
  "When someone misses a call, text them back and follow up after 2 days if they don't reply",
  "For leads over $40k, ask me before sending anything, then hand them to nurture",
  "After a job is completed, ask for a review and remind me if there's no reply in 3 days",
];

/** Build with AI: describe it, get a validated draft in the builder. Drafts never run until published. */
export function BuildWithAiDialog({ disabled }: { disabled?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [pending, start] = useTransition();

  function build() {
    start(async () => {
      const res = await api<{ id: string; issues: { message: string }[] }>("/api/workflows/build-with-ai", "POST", { prompt });
      if (!res) return;
      toast.success("Draft ready. Review it, test it, then publish.");
      setOpen(false);
      router.push(`/workflows/${res.id}`);
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" className="rounded-full bg-ink text-white hover:opacity-90" disabled={disabled}>
          <Sparkles /> Build with AI
        </Button>
      </DialogTrigger>
      <DialogContent title="Build with AI" description="Describe what should happen. You get a draft workflow to review; nothing runs until you publish it.">
        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          rows={5}
          maxLength={2000}
          placeholder="Describe the automation you want…"
          className="w-full rounded-xl border border-slate-200 p-3 text-sm focus:outline-none focus:ring-2 focus:ring-brand-primary/40"
          aria-label="Describe the automation"
        />
        <div className="mt-2 flex flex-wrap gap-1.5">
          {EXAMPLES.map((e) => (
            <button
              key={e}
              type="button"
              onClick={() => setPrompt(e)}
              className="rounded-full bg-slate-100 px-2.5 py-1 text-left text-xs text-ink-muted hover:text-ink"
            >
              {e}
            </button>
          ))}
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="outline" size="sm" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button variant="brand" size="sm" disabled={pending || prompt.trim().length < 8} onClick={build}>
            {pending ? "Building…" : "Build draft"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
