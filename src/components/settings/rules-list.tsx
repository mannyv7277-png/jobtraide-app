"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { api } from "@/lib/api/client";

interface Rule {
  id: string;
  key: string;
  label: string;
  description: string | null;
  enabled: boolean;
  config: Record<string, unknown>;
}

/** Supervisor rules with toggles, plus the settings that have numbers or times. */
export function RulesList({ rules, canManage }: { rules: Rule[]; canManage: boolean }) {
  return (
    <ul className="divide-y divide-slate-100">
      {rules.map((r) => (
        <RuleItem key={r.id} r={r} canManage={canManage} />
      ))}
    </ul>
  );
}

function RuleItem({ r, canManage }: { r: Rule; canManage: boolean }) {
  const router = useRouter();
  const [on, setOn] = useState(r.enabled);
  const [busy, start] = useTransition();
  const patch = (body: Record<string, unknown>) =>
    start(async () => {
      const ok = await api(`/api/supervisor/rules/${r.id}`, "PATCH", body);
      if (ok) router.refresh();
    });
  return (
    <li className="py-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium">{r.label}</p>
          <p className="text-xs text-ink-muted">{r.description}</p>
        </div>
        <Switch
          checked={on}
          label={r.label}
          disabled={!canManage || busy}
          onChange={(v) => {
            setOn(v);
            patch({ enabled: v });
          }}
        />
      </div>
      {r.key === "quiet_hours" ? (
        <form
          className="mt-2 flex items-center gap-2 text-xs text-ink-muted"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            patch({ config: { start: f.get("start"), end: f.get("end") } });
          }}
        >
          From <Input name="start" type="time" defaultValue={String(r.config.start ?? "21:00")} className="h-8 w-28" disabled={!canManage} /> to
          <Input name="end" type="time" defaultValue={String(r.config.end ?? "08:00")} className="h-8 w-28" disabled={!canManage} />
          {canManage ? <button className="rounded-full bg-slate-100 px-3 py-1 font-medium text-ink">Save</button> : null}
        </form>
      ) : null}
      {r.key === "max_unanswered" ? (
        <form
          className="mt-2 flex items-center gap-2 text-xs text-ink-muted"
          onSubmit={(e) => {
            e.preventDefault();
            patch({ config: { max: Number(new FormData(e.currentTarget).get("max")) } });
          }}
        >
          Stop after <Input name="max" type="number" min={1} max={10} defaultValue={Number(r.config.max ?? 3)} className="h-8 w-20" disabled={!canManage} />{" "}
          messages
          {canManage ? <button className="rounded-full bg-slate-100 px-3 py-1 font-medium text-ink">Save</button> : null}
        </form>
      ) : null}
    </li>
  );
}
