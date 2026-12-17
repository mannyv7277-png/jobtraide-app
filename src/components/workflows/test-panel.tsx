"use client";
import { FlaskConical, X } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { FlowNode, LabelVars } from "./builder";
import { displayText } from "./node-meta";

export interface TestResult {
  runId: string;
  status: string;
  error: string | null;
  steps: { node_id: string; node_type: string; status: string; output: unknown; error: string | null; label: string }[];
  drafts: { nodeId: string; channel: string; to: string; body: string; outcome: string }[];
}

const STATUS_VARIANT: Record<string, "success" | "warning" | "default" | "danger"> = {
  succeeded: "success",
  skipped: "default",
  needs_approval: "warning",
  failed: "danger",
};

/** Test run panel: dry run with a sample from this workspace; nothing is sent or booked. */
export function TestPanel({
  busy,
  result,
  nodes,
  vars,
  onRun,
  onClose,
}: {
  busy: boolean;
  result: TestResult | null;
  nodes: FlowNode[];
  vars: LabelVars;
  onRun: (sample: string) => void;
  onClose: () => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const label = (id: string) => displayText(nodes.find((n) => n.id === id)?.data.label ?? id, vars);
  return (
    <div
      className="absolute inset-x-4 bottom-4 z-10 mx-auto max-h-[55%] max-w-3xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 shadow-xl"
      data-testid="test-panel"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <p className="font-semibold">Test run</p>
          <p className="text-xs text-ink-muted">Dry run with your latest matching record. No messages are sent and nothing is booked.</p>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="brand" disabled={busy} onClick={() => onRun("default")} data-testid="run-test">
            <FlaskConical /> {busy ? "Running…" : result ? "Run again" : "Run test"}
          </Button>
          <button onClick={onClose} aria-label="Close test panel" className="rounded p-1 text-ink-muted hover:bg-slate-100">
            <X className="size-4" />
          </button>
        </div>
      </div>
      {result && (
        <div className="space-y-3">
          <p className="text-sm">
            Result: <Badge variant={STATUS_VARIANT[result.status] ?? "default"}>{result.status.replace("_", " ")}</Badge>
            {result.error ? <span className="ml-2 text-red-600">{result.error}</span> : null}
          </p>
          <ol className="space-y-1" data-testid="test-steps">
            {result.steps.map((s, i) => (
              <li key={`${s.node_id}-${i}`} className="rounded-xl border border-slate-100">
                <button
                  className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm"
                  onClick={() => setOpen(open === `${i}` ? null : `${i}`)}
                >
                  <span className="truncate">
                    <span className="mr-2 tabular-nums text-ink-muted">{i + 1}.</span>
                    {label(s.node_id)}
                  </span>
                  <Badge variant={STATUS_VARIANT[s.status] ?? "default"}>{s.status.replace("_", " ")}</Badge>
                </button>
                {open === `${i}` && (
                  <pre className="max-h-48 overflow-auto border-t border-slate-100 bg-slate-50 px-3 py-2 text-xs">
                    {JSON.stringify(s.error ? { error: s.error, output: s.output } : s.output, null, 2)}
                  </pre>
                )}
              </li>
            ))}
          </ol>
          {result.drafts.length > 0 && (
            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-ink-muted">Messages it would send</p>
              <ul className="space-y-1.5" data-testid="test-drafts">
                {result.drafts.map((d, i) => (
                  <li key={i} className="rounded-xl border border-dashed border-slate-300 px-3 py-2 text-sm">
                    <p className="text-xs text-ink-muted">
                      {label(d.nodeId)} · {d.channel} to {d.to} · {d.outcome}
                    </p>
                    <p className="mt-0.5 whitespace-pre-wrap">{d.body}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
