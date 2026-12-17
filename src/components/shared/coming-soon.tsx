import { Sparkles } from "lucide-react";
import { PageHeader } from "./page-header";

/** Placeholder for screens scheduled in later phases (spec section 22). */
export function ComingSoon({ title, phase, children }: { title: string; phase: number; children?: React.ReactNode }) {
  return (
    <div>
      <PageHeader title={title} />
      <div className="card flex flex-col items-center gap-3 px-6 py-16 text-center">
        <span className="flex size-12 items-center justify-center rounded-2xl bg-brand-ai/10 text-brand-ai">
          <Sparkles className="size-5" />
        </span>
        <p className="text-base font-semibold">Arrives in Phase {phase}</p>
        <div className="max-w-md text-sm text-ink-muted">{children}</div>
      </div>
    </div>
  );
}
