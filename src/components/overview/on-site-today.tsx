import { HardHat } from "lucide-react";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";

export interface OnSiteRow {
  jobId: string;
  title: string;
  crew: string | null;
  lead: string | null;
  progress: number;
  divisionKey: string | null;
}

export function OnSiteToday({ rows, fieldTeamLabel, jobLabel }: { rows: OnSiteRow[]; fieldTeamLabel: string; jobLabel: string }) {
  return (
    <Card>
      <CardTitle>On site today</CardTitle>
      <CardDescription className="mt-1">{fieldTeamLabel} updates from site managers</CardDescription>
      {rows.length === 0 ? (
        <p className="mt-4 text-sm text-ink-muted">No {jobLabel.toLowerCase()}s scheduled on site today.</p>
      ) : (
        <ul className="mt-4 grid gap-3 md:grid-cols-2">
          {rows.map((r) => (
            <li key={r.jobId} className="flex items-center gap-3 rounded-2xl border border-slate-100 p-3">
              <span
                className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-slate-200 to-slate-100 text-slate-500"
                aria-hidden
              >
                <HardHat className="size-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{r.title}</p>
                <p className="truncate text-xs text-ink-muted">{[r.crew, r.lead].filter(Boolean).join(" · ")}</p>
                <div className="mt-1.5 flex items-center gap-2">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full rounded-full bg-brand-primary" style={{ width: `${r.progress}%` }} />
                  </div>
                  <span className="text-xs tabular-nums text-ink-muted">{r.progress}%</span>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
