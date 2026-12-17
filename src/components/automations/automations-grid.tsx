"use client";
import { CheckCircle2, Clock, Sparkles, TrendingUp, Zap } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { BuildWithAiDialog } from "@/components/automations/build-with-ai-dialog";
import { Icon } from "@/components/shared/icon";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { api } from "@/lib/api/client";
import { cn } from "@/lib/utils";

export interface GridAutomation {
  id: string;
  key: string;
  name: string;
  description: string | null;
  category: string;
  icon: string | null;
  color: string;
  enabled: boolean;
  agentName: string | null;
  agentColor: string;
  runs: number;
}

const CATEGORIES: { key: string; label: string }[] = [
  { key: "all", label: "All" },
  { key: "leads", label: "Leads" },
  { key: "nurture_sequences", label: "Nurture & sequences" },
  { key: "jobs_site", label: "Jobs & site" },
  { key: "money", label: "Money" },
  { key: "reviews", label: "Reviews" },
];

function Stat({ icon: I, tint, label, value, sub }: { icon: typeof Zap; tint: string; label: string; value: string; sub: string }) {
  return (
    <div className="card flex flex-col gap-3 p-4">
      <span className="flex size-9 items-center justify-center rounded-xl" style={{ background: `${tint}1A`, color: tint }}>
        <I className="size-4" />
      </span>
      <div>
        <p className="text-xs font-medium text-ink-muted">{label}</p>
        <p className="mt-0.5 text-2xl font-semibold tabular-nums tracking-tight">{value}</p>
        <p className="mt-0.5 text-xs text-ink-muted">{sub}</p>
      </div>
    </div>
  );
}

export function AutomationsGrid({
  items,
  canManage,
  header,
  stats,
}: {
  items: GridAutomation[];
  canManage: boolean;
  header: { on: number; total: number };
  stats: { runs: number; live: number; hours: number; weeks: number; pipeline: string; successRate: number | null; neededHuman: number };
}) {
  const router = useRouter();
  const [tab, setTab] = useState("all");
  const [state, setState] = useState(() => new Map(items.map((a) => [a.id, a.enabled])));
  const [opening, startOpen] = useTransition();
  const counts = useMemo(() => {
    const m = new Map<string, number>([["all", items.length]]);
    for (const a of items) m.set(a.category, (m.get(a.category) ?? 0) + 1);
    return m;
  }, [items]);
  const shown = tab === "all" ? items : items.filter((a) => a.category === tab);
  const onCount = [...state.values()].filter(Boolean).length;

  async function toggle(a: GridAutomation, enabled: boolean) {
    setState((s) => new Map(s).set(a.id, enabled));
    const res = await api<{ enabled: boolean; cancelled: number }>(`/api/automations/${a.id}/toggle`, "PATCH", { enabled });
    if (!res) {
      setState((s) => new Map(s).set(a.id, !enabled));
      return;
    }
    toast.success(`${a.name} ${enabled ? "is on" : "is off"}${res.cancelled ? ` · stopped ${res.cancelled} waiting` : ""}`);
    router.refresh();
  }

  function open(a: GridAutomation) {
    startOpen(async () => {
      const res = await api<{ workflowId: string }>(`/api/automations/${a.id}/open`, "POST");
      if (res) router.push(`/workflows/${res.workflowId}`);
    });
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Automations"
        description={`${onCount} of ${header.total} running · each one is a workflow run by an agent`}
        actions={
          <>
            <Button asChild variant="outline" size="sm">
              <Link href="/supervisor">Supervisor</Link>
            </Button>
            <BuildWithAiDialog disabled={!canManage} />
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" data-testid="automation-stats">
        <Stat icon={Zap} tint="#7C5CFF" label="Runs this month" value={stats.runs.toLocaleString()} sub={`across ${stats.live} live automations`} />
        <Stat icon={Clock} tint="#1F5FE0" label="Office hours saved" value={`${stats.hours}h`} sub={`about ${stats.weeks} working weeks`} />
        <Stat icon={TrendingUp} tint="#22B573" label="Pipeline it touched" value={stats.pipeline} sub="leads it replied to or chased" />
        <Stat
          icon={CheckCircle2}
          tint="#F5A524"
          label="Success rate"
          value={stats.successRate == null ? "–" : `${stats.successRate}%`}
          sub={`${stats.neededHuman} runs needed a person`}
        />
      </div>

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Categories">
        {CATEGORIES.map((c) => (
          <button
            key={c.key}
            role="tab"
            aria-selected={tab === c.key}
            onClick={() => setTab(c.key)}
            className={cn(
              "rounded-full border px-3 py-1.5 text-sm transition-colors",
              tab === c.key ? "border-ink bg-ink text-white" : "border-slate-200 bg-white text-ink-muted hover:text-ink",
            )}
          >
            {c.label} <span className="ml-1 tabular-nums opacity-70">{counts.get(c.key) ?? 0}</span>
          </button>
        ))}
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        {shown.map((a) => {
          const enabled = state.get(a.id) ?? a.enabled;
          return (
            <div key={a.id} className={cn("card flex flex-col gap-3 p-4 transition-opacity", !enabled && "opacity-60")} data-testid={`automation-${a.key}`}>
              <div className="flex items-start justify-between gap-3">
                <span className="flex size-10 items-center justify-center rounded-xl" style={{ background: `${a.color}1A`, color: a.color }}>
                  <Icon name={a.icon ?? "zap"} className="size-5" />
                </span>
                <Switch checked={enabled} disabled={!canManage} label={`${enabled ? "Turn off" : "Turn on"} ${a.name}`} onChange={(v) => toggle(a, v)} />
              </div>
              <div>
                <h3 className="font-semibold text-ink">{a.name}</h3>
                <p className="mt-1 line-clamp-2 text-sm text-ink-muted">{a.description}</p>
              </div>
              <div className="mt-auto flex items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs">
                <div className="flex min-w-0 items-center gap-3 text-ink-muted">
                  {a.agentName && (
                    <span className="flex items-center gap-1.5 truncate">
                      <span className="size-2 shrink-0 rounded-full" style={{ background: a.agentColor }} />
                      {a.agentName}
                    </span>
                  )}
                  <span className="tabular-nums">
                    {a.runs} run{a.runs === 1 ? "" : "s"}
                  </span>
                </div>
                <Button variant="outline" size="sm" disabled={opening} onClick={() => open(a)}>
                  Open
                </Button>
              </div>
            </div>
          );
        })}
      </div>
      <p className="flex items-center gap-1.5 text-xs text-ink-muted">
        <Sparkles className="size-3.5" /> Switching an automation off stops new runs and cancels ones that are waiting.
      </p>
    </div>
  );
}
