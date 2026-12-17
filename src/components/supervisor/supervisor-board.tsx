"use client";
import { Check, Pause, Plus, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { Icon } from "@/components/shared/icon";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { api } from "@/lib/api/client";
import { createClient } from "@/lib/supabase/client";
import { relativeTime } from "@/lib/tenant/format";
import type { SupervisorMode } from "@/lib/tenant/types";
import { cn } from "@/lib/utils";
import { AgentDrawer } from "./agent-drawer";
import { NewAgentDialog } from "./new-agent-dialog";

export interface BoardAgent {
  id: string;
  key: string;
  name: string;
  description: string | null;
  instructions: string | null;
  tone: string;
  modelTier: "fast" | "best" | "workspace_default";
  channels: { whatsapp: boolean; sms: boolean; email: boolean; voice: boolean };
  color: string;
  icon: string | null;
  status: string;
  pausedReason: string | null;
  currentTask: string | null;
  progress: number;
  handoffCondition: string | null;
  handoffOptions: string[];
  maxUnanswered: number;
  workingHours: { mode: "24_7" | "business" | "custom"; start?: string; end?: string; days?: number[] } | null;
  enabled: boolean;
  doneToday: number;
  inQueue: number;
  workflows: { id: string; name: string; icon: string | null; enabled: boolean }[];
}

export interface BoardData {
  workspaceId: string;
  mode: SupervisorMode;
  canManage: boolean;
  left: BoardAgent[];
  right: BoardAgent[];
  custom: BoardAgent[];
  metrics: { working: number; total: number; inFlight: number; handoffsToday: number; needsOk: number; fixedByItself: number; doneOnTimePct: number | null };
  approvals: {
    id: string;
    kind: string;
    title: string;
    summary: string | null;
    draftBody: string | null;
    at: string;
    executionError: string | null;
    agent: { name: string; color: string; icon: string | null } | null;
  }[];
  rules: { id: string; key: string; label: string; description: string | null; enabled: boolean; config: Record<string, unknown> }[];
  decisions: { id: string; kind: string; title: string; detail: string | null; at: string; agent: { color: string; icon: string | null } | null }[];
}

const STATUS: Record<string, { label: string; cls: string }> = {
  working: { label: "Working", cls: "bg-emerald-50 text-emerald-700" },
  needs_you: { label: "Needs you", cls: "bg-amber-50 text-amber-700" },
  idle: { label: "Idle", cls: "bg-slate-100 text-slate-600" },
  paused: { label: "Paused", cls: "bg-red-50 text-red-700" },
  error: { label: "Error", cls: "bg-red-50 text-red-700" },
};

const DECISION_ICON: Record<string, string> = {
  routed: "zap",
  flagged: "alert-triangle",
  stopped_sequence: "octagon",
  handed_off: "hand",
  fixed: "check",
  paused_agent: "pause",
  resumed_agent: "play",
  approval_created: "shield",
  approved: "check",
  declined: "x",
  blocked: "octagon",
};

function useLive(workspaceId: string) {
  const router = useRouter();
  useEffect(() => {
    const supabase = createClient();
    let timer: ReturnType<typeof setTimeout> | null = null;
    const refresh = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => router.refresh(), 300);
    };
    const filter = `workspace_id=eq.${workspaceId}`;
    const ch = supabase
      .channel(`supervisor-${workspaceId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "supervisor_decisions", filter }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "approvals", filter }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "agents", filter }, refresh)
      .subscribe();
    return () => {
      if (timer) clearTimeout(timer);
      supabase.removeChannel(ch);
    };
  }, [workspaceId, router]);
}

function ModeSwitch({ mode, canManage }: { mode: SupervisorMode; canManage: boolean }) {
  const router = useRouter();
  const [current, setCurrent] = useState(mode);
  const [busy, start] = useTransition();
  useEffect(() => setCurrent(mode), [mode]);
  const set = (m: SupervisorMode) =>
    start(async () => {
      const prev = current;
      setCurrent(m);
      const r = await api("/api/supervisor/mode", "POST", { mode: m });
      if (!r) setCurrent(prev);
      else {
        toast.success(m === "paused" ? "Paused. No agent will send anything." : m === "autopilot" ? "Autopilot on." : "Agents will ask before sending.");
        router.refresh();
      }
    });
  const opts: [SupervisorMode, string][] = [
    ["autopilot", "Autopilot"],
    ["ask_before_sending", "Ask before sending"],
    ["paused", "Pause all"],
  ];
  return (
    <div className="flex rounded-full bg-white p-1 shadow-sm ring-1 ring-slate-200/70" role="radiogroup" aria-label="Supervisor mode">
      {opts.map(([m, label]) => (
        <button
          key={m}
          role="radio"
          aria-checked={current === m}
          disabled={!canManage || busy}
          onClick={() => current !== m && set(m)}
          className={cn(
            "rounded-full px-3 py-1.5 text-sm font-medium transition-colors disabled:cursor-not-allowed",
            current === m ? (m === "paused" ? "bg-red-600 text-white" : "bg-slate-900 text-white") : "text-ink-muted hover:text-ink",
          )}
        >
          {m === "paused" ? <Pause className="mr-1 inline size-3.5" /> : null}
          {label}
        </button>
      ))}
    </div>
  );
}

function AgentCard({ a, onOpen }: { a: BoardAgent; onOpen: () => void }) {
  const st = STATUS[a.status] ?? STATUS.idle!;
  return (
    <button
      onClick={onOpen}
      className="w-full rounded-[var(--radius)] bg-white p-4 text-left shadow-sm ring-1 ring-slate-200/70 transition hover:-translate-y-0.5 hover:shadow-md"
    >
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl" style={{ background: `${a.color}1A`, color: a.color }}>
          <Icon name={a.icon ?? "bot"} className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <p className="truncate font-semibold text-ink">{a.name}</p>
            <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium", st.cls)}>{st.label}</span>
          </div>
          <p className="mt-0.5 line-clamp-2 min-h-[2.25rem] text-xs text-ink-muted">
            {a.status === "paused" && a.pausedReason === "circuit_breaker" ? "Paused by the circuit breaker" : (a.currentTask ?? "Waiting for work")}
          </p>
        </div>
      </div>
      <div className="mt-3 h-1 overflow-hidden rounded-full bg-slate-100">
        <div className="h-full rounded-full" style={{ width: `${Math.max(4, Math.min(100, a.progress))}%`, background: a.color }} />
      </div>
      <p className="mt-2 flex justify-between text-[11px] text-ink-muted">
        <span>{a.inQueue} in queue</span>
        <span>{a.doneToday} done today</span>
      </p>
    </button>
  );
}

function Hub({ m, latest }: { m: BoardData["metrics"]; latest: BoardData["decisions"][number] | undefined }) {
  const tiles: [string, string | number][] = [
    ["Hand-offs today", m.handoffsToday],
    ["Need your OK", m.needsOk],
    ["Fixed by itself", m.fixedByItself],
    ["Done on time", m.doneOnTimePct === null ? "—" : `${Math.round(m.doneOnTimePct)}%`],
  ];
  return (
    <Card className="flex h-full flex-col items-center justify-center text-center">
      <div
        className="relative flex size-24 items-center justify-center rounded-full shadow-lg"
        style={{ background: "conic-gradient(from 210deg, #7C5CFF, #12A3B5, #22B573, #F5A524, #EF4444, #7C5CFF)" }}
      >
        <span className="absolute inset-1.5 rounded-full bg-white/30 backdrop-blur" />
        <Sparkles className="relative size-9 text-white drop-shadow" />
      </div>
      <p className="mt-4 text-lg font-semibold text-ink">Supervisor</p>
      <p className="text-sm text-ink-muted">
        {m.working} of {m.total} agents working · {m.inFlight} tasks in flight
      </p>
      <div className="mt-4 w-full rounded-xl bg-slate-50 px-3 py-2 text-left">
        <p className="text-[10px] font-semibold uppercase tracking-widest text-brand-ai">Thinking</p>
        <p className="truncate text-sm text-ink">{latest ? `${latest.title}${latest.detail ? ` · ${latest.detail}` : ""}` : "Watching for new work"}</p>
      </div>
      <div className="mt-3 grid w-full grid-cols-2 gap-2">
        {tiles.map(([label, value]) => (
          <div key={label} className="rounded-xl bg-slate-50 px-3 py-2 text-left">
            <p className="text-xl font-semibold text-ink">{value}</p>
            <p className="text-[11px] text-ink-muted">{label}</p>
          </div>
        ))}
      </div>
    </Card>
  );
}

function ApprovalCard({ a, canManage }: { a: BoardData["approvals"][number]; canManage: boolean }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(a.draftBody ?? "");
  const decide = (decision: "approve" | "decline") =>
    start(async () => {
      const r = await api<{ status: string; execution: { outcome?: string; reason?: string; error?: string } | null }>(
        `/api/approvals/${a.id}/decision`,
        "POST",
        {
          decision,
          edited_body: editing && draft !== a.draftBody ? draft : undefined,
        },
      );
      if (!r) return;
      const o = r.execution?.outcome;
      if (decision === "decline") toast.success("Declined.");
      else if (!o || o === "executed") toast.success("Approved and done.");
      else if (o === "queued_quiet_hours") toast.success("Approved. It goes out after quiet hours.");
      else toast.error(`Approved, but it didn't run: ${r.execution?.reason ?? r.execution?.error ?? o}`);
      router.refresh();
    });
  return (
    <li className="rounded-xl border border-slate-100 p-3">
      <div className="flex gap-3">
        <span
          className="flex size-9 shrink-0 items-center justify-center rounded-xl"
          style={{ background: `${a.agent?.color ?? "#64748B"}1A`, color: a.agent?.color ?? "#64748B" }}
        >
          <Icon name={a.agent?.icon ?? "shield"} className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold leading-snug text-ink">{a.title}</p>
          {a.summary ? <p className="mt-0.5 text-sm text-ink-muted">{a.summary}</p> : null}
          <p className="mt-0.5 text-[11px] text-ink-muted">
            {a.agent?.name ?? "Automation"} · {relativeTime(a.at)}
          </p>
          {a.draftBody ? (
            editing ? (
              <Textarea className="mt-2" value={draft} onChange={(e) => setDraft(e.target.value)} rows={3} aria-label="Message draft" />
            ) : (
              <p className="mt-2 whitespace-pre-wrap rounded-lg bg-slate-50 px-3 py-2 text-sm text-ink">&ldquo;{a.draftBody}&rdquo;</p>
            )
          ) : null}
          {a.executionError ? <p className="mt-1 text-xs text-red-600">{a.executionError}</p> : null}
        </div>
      </div>
      {canManage ? (
        <div className="mt-3 flex justify-end gap-2">
          {a.draftBody && !editing ? (
            <Button size="sm" variant="ghost" onClick={() => setEditing(true)} disabled={busy}>
              Edit
            </Button>
          ) : null}
          <Button size="sm" variant="outline" onClick={() => decide("decline")} disabled={busy}>
            Decline
          </Button>
          <Button size="sm" onClick={() => decide("approve")} disabled={busy}>
            <Check /> Approve
          </Button>
        </div>
      ) : null}
    </li>
  );
}

function RuleRow({ r, canManage }: { r: BoardData["rules"][number]; canManage: boolean }) {
  const router = useRouter();
  const [on, setOn] = useState(r.enabled);
  const [busy, start] = useTransition();
  useEffect(() => setOn(r.enabled), [r.enabled]);
  const toggle = (v: boolean) =>
    start(async () => {
      setOn(v);
      const ok = await api(`/api/supervisor/rules/${r.id}`, "PATCH", { enabled: v });
      if (!ok) setOn(!v);
      else router.refresh();
    });
  const always = r.key === "ask_discount_late_fee";
  return (
    <li className="flex items-center justify-between gap-3 py-3">
      <div>
        <p className="text-sm font-medium text-ink">{r.label}</p>
        <p className="text-xs text-ink-muted">
          {r.description}
          {always && !on ? " · Discounts and late fees still always need your OK." : ""}
        </p>
      </div>
      <Switch checked={on} onChange={toggle} disabled={!canManage || busy} label={r.label} />
    </li>
  );
}

export function SupervisorBoard({ data }: { data: BoardData }) {
  useLive(data.workspaceId);
  const [openId, setOpenId] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const all = [...data.left, ...data.right, ...data.custom];
  const open = all.find((a) => a.id === openId) ?? null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">Supervisor</h1>
          <p className="mt-1 text-sm text-ink-muted">One AI watching every agent, handing out the work and stopping it when something needs you.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ModeSwitch mode={data.mode} canManage={data.canManage} />
          {data.canManage ? (
            <Button onClick={() => setNewOpen(true)}>
              <Plus /> New agent
            </Button>
          ) : null}
        </div>
      </div>

      {data.mode === "paused" ? (
        <div className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
          Pause all is on. Messages still come in and are saved, but no agent sends anything.
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[1fr_minmax(280px,340px)_1fr]">
        <div className="relative space-y-3">
          {data.left.map((a) => (
            <AgentCard key={a.id} a={a} onOpen={() => setOpenId(a.id)} />
          ))}
        </div>
        <div className="relative order-first lg:order-none">
          {/* Decorative connectors from the hub to the agent columns (desktop). */}
          <svg
            className="pointer-events-none absolute inset-y-8 -left-4 -right-4 hidden h-[calc(100%-4rem)] w-[calc(100%+2rem)] lg:block"
            aria-hidden
            preserveAspectRatio="none"
            viewBox="0 0 100 100"
          >
            {[12.5, 37.5, 62.5, 87.5].map((y) => (
              <g key={y} stroke="#CBD5E1" strokeDasharray="1.5 1.5" strokeWidth="0.4" fill="none">
                <path d={`M 0 ${y} C 15 ${y}, 15 50, 30 50`} />
                <path d={`M 100 ${y} C 85 ${y}, 85 50, 70 50`} />
              </g>
            ))}
          </svg>
          <div className="relative h-full">
            <Hub m={data.metrics} latest={data.decisions[0]} />
          </div>
        </div>
        <div className="space-y-3">
          {data.right.map((a) => (
            <AgentCard key={a.id} a={a} onOpen={() => setOpenId(a.id)} />
          ))}
        </div>
      </div>

      {data.custom.length ? (
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">Your agents</p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {data.custom.map((a) => (
              <AgentCard key={a.id} a={a} onOpen={() => setOpenId(a.id)} />
            ))}
          </div>
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardTitle>Needs your OK</CardTitle>
          <CardDescription className="mt-1">Agents keep working on everything else</CardDescription>
          <ul className="mt-4 space-y-3">
            {data.approvals.length === 0 ? <li className="py-6 text-center text-sm text-ink-muted">Nothing needs you right now.</li> : null}
            {data.approvals.map((a) => (
              <ApprovalCard key={a.id} a={a} canManage={data.canManage} />
            ))}
          </ul>
        </Card>
        <Card>
          <CardTitle>Rules it follows</CardTitle>
          <CardDescription className="mt-1">Change these any time</CardDescription>
          <ul className="mt-2 divide-y divide-slate-100">
            {data.rules.map((r) => (
              <RuleRow key={r.id} r={r} canManage={data.canManage} />
            ))}
          </ul>
        </Card>
      </div>

      <Card>
        <div className="flex items-start justify-between">
          <div>
            <CardTitle>Supervisor decisions</CardTitle>
            <CardDescription className="mt-1">Why each task went where it did</CardDescription>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600">
            <span className="size-2 animate-pulse rounded-full bg-emerald-500" /> Live
          </span>
        </div>
        <ul className="mt-4 divide-y divide-slate-50">
          {data.decisions.length === 0 ? <li className="py-4 text-sm text-ink-muted">No decisions yet.</li> : null}
          {data.decisions.map((d) => (
            <li key={d.id} className="flex items-start gap-3 py-2.5">
              <span
                className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-xl"
                style={{ background: `${d.agent?.color ?? "#7C5CFF"}1A`, color: d.agent?.color ?? "#7C5CFF" }}
              >
                <Icon name={DECISION_ICON[d.kind] ?? d.agent?.icon ?? "sparkles"} className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-ink">{d.title}</p>
                {d.detail ? <p className="truncate text-xs text-ink-muted">{d.detail}</p> : null}
              </div>
              <span className="shrink-0 text-xs text-ink-muted">{relativeTime(d.at)}</span>
            </li>
          ))}
        </ul>
      </Card>

      <AgentDrawer agent={open} canManage={data.canManage} onClose={() => setOpenId(null)} />
      <NewAgentDialog open={newOpen} onOpenChange={setNewOpen} />
    </div>
  );
}
