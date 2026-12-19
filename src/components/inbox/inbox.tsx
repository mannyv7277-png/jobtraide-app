"use client";
import {
  ArrowLeft,
  Check,
  CheckCheck,
  Clock,
  Hand,
  Info,
  Mail,
  MessageCircle,
  MessageSquare,
  PhoneMissed,
  Search,
  Send,
  Sparkles,
  StickyNote,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { bookVisit, setEnquiryStage } from "@/app/(dashboard)/inquiries/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { statusText } from "@/components/shared/status";
import { Input, Label, NativeSelect, Textarea } from "@/components/ui/input";
import { api } from "@/lib/api/client";
import { createClient } from "@/lib/supabase/client";
import { formatDate, formatDateTime, formatMoney, relativeTime } from "@/lib/tenant/format";
import type { FormatContext, SupervisorMode } from "@/lib/tenant/types";
import { cn } from "@/lib/utils";
import { SimulatorButton } from "./simulator";

export interface InboxThread {
  id: string;
  name: string;
  channel: string;
  preview: string;
  at: string | null;
  unread: number;
  statusLabel: string | null;
  aiEnabled: boolean;
  needsHuman: boolean;
}

export interface InboxMessage {
  id: string;
  direction: "inbound" | "outbound";
  channel: string;
  status: string;
  body: string;
  at: string;
  approvalId: string | null;
  scheduledFor: string | null;
  error: string | null;
  agent: { name: string; color: string } | null;
  user: string | null;
}

export interface InboxData {
  workspaceId: string;
  fmt: FormatContext;
  siteVisit: string;
  canApprove: boolean;
  canSend: boolean;
  mockMode: boolean;
  supervisorMode: SupervisorMode;
  filter: "all" | "unread" | "needs_human" | "ai";
  channel: string | null;
  search: string;
  threads: InboxThread[];
  selected: {
    thread: {
      id: string;
      channel: string;
      statusLabel: string | null;
      aiEnabled: boolean;
      needsHuman: boolean;
      takeoverBy: string | null;
      agent: { name: string; color: string; icon: string | null } | null;
    };
    messages: InboxMessage[];
    contact: {
      id: string;
      name: string | null;
      phone: string | null;
      email: string | null;
      address: string | null;
      source: string | null;
      smsConsent: boolean;
      smsOptedOut: boolean;
      emailOptedOut: boolean;
      doNotContact: boolean;
    } | null;
    enquiry: {
      id: string;
      stageKey: string | null;
      division: string | null;
      valueCents: number | null;
      qualified: boolean | null;
      inServiceArea: boolean | null;
      answers: { key: string; label: string; value: string }[];
    } | null;
    stages: { key: string; label: string }[];
    appointments: { id: string; title: string; startsAt: string; status: string }[];
    quotes: { id: string; number: string; status: string; totalCents: number }[];
    jobs: { id: string; title: string; status: string }[];
  } | null;
}

export const CHANNEL_STYLE: Record<string, { label: string; color: string; Icon: typeof MessageSquare }> = {
  sms: { label: "SMS", color: "#1F5FE0", Icon: MessageSquare },
  whatsapp: { label: "WhatsApp", color: "#22B573", Icon: MessageCircle },
  email: { label: "Email", color: "#64748B", Icon: Mail },
  voice: { label: "Missed call", color: "#EF4444", Icon: PhoneMissed },
  web: { label: "Website", color: "#0EA5E9", Icon: MessageSquare },
  meta: { label: "Meta", color: "#1877F2", Icon: MessageCircle },
  google: { label: "Google", color: "#EA4335", Icon: MessageSquare },
  internal: { label: "Note", color: "#94A3B8", Icon: StickyNote },
};

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter((p) => /[a-z0-9]/i.test(p[0] ?? ""))
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}

function Avatar({ name, channel }: { name: string; channel: string }) {
  const ch = CHANNEL_STYLE[channel] ?? CHANNEL_STYLE.sms!;
  return (
    <span className="relative flex size-10 shrink-0 items-center justify-center rounded-full bg-slate-100 text-sm font-semibold text-slate-600">
      {initials(name) || "?"}
      <span className="absolute -bottom-0.5 -right-0.5 flex size-4 items-center justify-center rounded-full ring-2 ring-white" style={{ background: ch.color }}>
        <ch.Icon className="size-2.5 text-white" />
      </span>
    </span>
  );
}

function statusTone(label: string | null) {
  if (!label) return "bg-slate-100 text-slate-600";
  if (/needs you/i.test(label)) return "bg-amber-50 text-amber-700";
  if (/new/i.test(label)) return "bg-brand-primary/10 text-brand-primary";
  if (/booked|won|qualified/i.test(label)) return "bg-emerald-50 text-emerald-700";
  if (/lost/i.test(label)) return "bg-red-50 text-red-700";
  return "bg-slate-100 text-slate-600";
}

/** Realtime: new messages / thread changes for this workspace refresh the server data (debounced). */
function useLiveRefresh(workspaceId: string) {
  const router = useRouter();
  useEffect(() => {
    const supabase = createClient();
    let timer: ReturnType<typeof setTimeout> | null = null;
    const refresh = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => router.refresh(), 250);
    };
    const channel = supabase
      .channel(`inbox-${workspaceId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "messages", filter: `workspace_id=eq.${workspaceId}` }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "threads", filter: `workspace_id=eq.${workspaceId}` }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "approvals", filter: `workspace_id=eq.${workspaceId}` }, refresh)
      .subscribe();
    return () => {
      if (timer) clearTimeout(timer);
      supabase.removeChannel(channel);
    };
  }, [workspaceId, router]);
}

export function Inbox({ data }: { data: InboxData }) {
  useLiveRefresh(data.workspaceId);
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [showDetails, setShowDetails] = useState(false);

  const href = (patch: Record<string, string | null>) => {
    const p = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === "") p.delete(k);
      else p.set(k, v);
    }
    const s = p.toString();
    return s ? `${pathname}?${s}` : pathname;
  };
  const hasThreadParam = params.has("t");
  const sel = data.selected;

  return (
    <div className="flex h-[calc(100dvh-10.5rem)] min-h-[560px] overflow-hidden rounded-[var(--radius)] bg-white shadow-sm ring-1 ring-slate-200/70">
      {/* Column 1: thread list */}
      <section className={cn("flex w-full shrink-0 flex-col border-r border-slate-100 md:w-[300px]", hasThreadParam && "hidden md:flex")}>
        <div className="space-y-2 border-b border-slate-100 p-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const q = new FormData(e.currentTarget).get("q") as string;
              router.push(href({ q, t: null }));
            }}
            className="relative"
          >
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted" />
            <Input name="q" defaultValue={data.search} placeholder="Search by name" className="pl-9" />
          </form>
          <div className="flex flex-wrap gap-1 text-xs">
            {(
              [
                ["all", "All"],
                ["unread", "Unread"],
                ["needs_human", "Needs human"],
                ["ai", "AI handling"],
              ] as const
            ).map(([k, label]) => (
              <Link
                key={k}
                href={href({ f: k === "all" ? null : k, t: null })}
                className={cn(
                  "rounded-full px-2.5 py-1 font-medium",
                  data.filter === k ? "bg-slate-900 text-white" : "bg-slate-100 text-ink-muted hover:text-ink",
                )}
              >
                {label}
              </Link>
            ))}
            <select
              aria-label="Channel"
              value={data.channel ?? ""}
              onChange={(e) => router.push(href({ ch: e.target.value || null, t: null }))}
              className="rounded-full bg-slate-100 px-2 py-1 text-xs font-medium text-ink-muted"
            >
              <option value="">All channels</option>
              {["sms", "whatsapp", "email", "web", "meta", "google"].map((c) => (
                <option key={c} value={c}>
                  {CHANNEL_STYLE[c]?.label ?? c}
                </option>
              ))}
            </select>
          </div>
        </div>
        <ul className="flex-1 overflow-y-auto">
          {data.threads.length === 0 ? <li className="p-6 text-center text-sm text-ink-muted">No conversations match.</li> : null}
          {data.threads.map((t) => (
            <li key={t.id}>
              <Link
                href={href({ t: t.id })}
                className={cn("flex gap-3 border-b border-slate-50 px-3 py-3 hover:bg-slate-50", sel?.thread.id === t.id && "bg-brand-primary/5")}
              >
                <Avatar name={t.name} channel={t.channel} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className={cn("truncate text-sm", t.unread ? "font-semibold text-ink" : "font-medium text-ink")}>{t.name}</p>
                    <span className="shrink-0 text-[11px] text-ink-muted">{t.at ? relativeTime(t.at) : ""}</span>
                  </div>
                  <p className="truncate text-xs text-ink-muted">{t.preview}</p>
                  <div className="mt-1 flex items-center gap-1.5">
                    {t.statusLabel ? (
                      <span className={cn("rounded-full px-1.5 py-0.5 text-[10px] font-medium", statusTone(t.statusLabel))}>{t.statusLabel}</span>
                    ) : null}
                    {!t.aiEnabled ? <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">You</span> : null}
                    {t.unread ? <span className="ml-auto size-2 rounded-full bg-brand-primary" aria-label="Unread" /> : null}
                  </div>
                </div>
              </Link>
            </li>
          ))}
        </ul>
        {data.mockMode && data.canApprove ? (
          <div className="border-t border-slate-100 p-3">
            <SimulatorButton />
          </div>
        ) : null}
      </section>

      {/* Column 2: message stream */}
      <section className={cn("min-w-0 flex-1 flex-col", hasThreadParam ? "flex" : "hidden md:flex")}>
        {sel ? (
          <Stream key={sel.thread.id} data={data} sel={sel} onDetails={() => setShowDetails((v) => !v)} backHref={href({ t: null })} />
        ) : (
          <div className="flex flex-1 items-center justify-center p-8 text-sm text-ink-muted">Pick a conversation.</div>
        )}
      </section>

      {/* Column 3: contact & stage details */}
      {sel ? (
        <aside
          className={cn(
            "w-[320px] shrink-0 overflow-y-auto border-l border-slate-100",
            showDetails ? "fixed inset-y-0 right-0 z-40 block bg-white shadow-xl xl:static xl:shadow-none" : "hidden xl:block",
          )}
        >
          <Details data={data} sel={sel} onClose={() => setShowDetails(false)} />
        </aside>
      ) : null}
    </div>
  );
}

function DaySeparator({ label }: { label: string }) {
  return (
    <div className="my-3 flex items-center gap-3 text-[11px] font-medium uppercase tracking-wide text-ink-muted">
      <span className="h-px flex-1 bg-slate-100" />
      {label}
      <span className="h-px flex-1 bg-slate-100" />
    </div>
  );
}

function Ticks({ status }: { status: string }) {
  if (status === "read") return <CheckCheck className="size-3.5 text-sky-300" aria-label="Read" />;
  if (status === "delivered") return <CheckCheck className="size-3.5" aria-label="Delivered" />;
  if (status === "sent") return <Check className="size-3.5" aria-label="Sent" />;
  if (status === "queued") return <Clock className="size-3.5" aria-label="Queued" />;
  if (status === "failed") return <X className="size-3.5 text-red-300" aria-label="Failed" />;
  return null;
}

function Stream({ data, sel, onDetails, backHref }: { data: InboxData; sel: NonNullable<InboxData["selected"]>; onDetails: () => void; backHref: string }) {
  const router = useRouter();
  const bottom = useRef<HTMLDivElement>(null);
  const [busy, startBusy] = useTransition();
  const t = sel.thread;
  const name = sel.contact?.name ?? sel.contact?.phone ?? "Customer";
  const ch = CHANNEL_STYLE[t.channel] ?? CHANNEL_STYLE.sms!;

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [sel.messages.length]);

  const toggleAi = () =>
    startBusy(async () => {
      const r = await api(`/api/enquiries/${t.id}/takeover`, "POST", { ai_enabled: !t.aiEnabled });
      if (r) {
        toast.success(t.aiEnabled ? "You took over. The AI will stay quiet here." : "Handed back to the AI.");
        router.refresh();
      }
    });

  const grouped = useMemo(() => {
    const out: { day: string; items: InboxMessage[] }[] = [];
    for (const m of sel.messages) {
      const day = formatDate(m.at, data.fmt, "EEEE, MMM d");
      if (out.at(-1)?.day !== day) out.push({ day, items: [] });
      out.at(-1)!.items.push(m);
    }
    return out;
  }, [sel.messages, data.fmt]);

  return (
    <>
      <header className="flex items-center gap-3 border-b border-slate-100 px-4 py-3">
        <Link href={backHref} className="rounded-full p-1 text-ink-muted hover:bg-slate-100 md:hidden" aria-label="Back">
          <ArrowLeft className="size-5" />
        </Link>
        <Avatar name={name} channel={t.channel} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold text-ink">{name}</p>
          <p className="flex items-center gap-1.5 text-xs text-ink-muted">
            <span style={{ color: ch.color }}>{ch.label}</span>·
            {t.aiEnabled ? (
              <span className="inline-flex items-center gap-1 text-brand-ai">
                <Sparkles className="size-3" /> AI handling{t.agent ? ` · ${t.agent.name}` : ""}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1">
                <Hand className="size-3" /> {t.takeoverBy ? `${t.takeoverBy} took over` : "You took over"}
              </span>
            )}
          </p>
        </div>
        {data.canSend ? (
          <Button size="sm" variant={t.aiEnabled ? "default" : "outline"} onClick={toggleAi} disabled={busy}>
            {t.aiEnabled ? "Take over" : "Hand back to AI"}
          </Button>
        ) : null}
        <Button size="icon" variant="ghost" className="xl:hidden" onClick={onDetails} aria-label="Details">
          <Info />
        </Button>
      </header>

      {data.supervisorMode === "paused" ? (
        <div className="bg-red-50 px-4 py-2 text-xs text-red-700">
          Pause all is on. Agents won&apos;t send anything until you switch it back on the Supervisor page.
        </div>
      ) : null}
      {t.needsHuman ? (
        <div className="bg-amber-50 px-4 py-2 text-xs text-amber-800">This conversation needs a person. The AI stopped and flagged it.</div>
      ) : null}

      <div className="flex-1 overflow-y-auto bg-slate-50/60 px-4 py-2">
        {grouped.map((g) => (
          <div key={g.day}>
            <DaySeparator label={g.day} />
            <div className="space-y-2">
              {g.items.map((m) => (
                <Bubble key={m.id} m={m} data={data} />
              ))}
            </div>
          </div>
        ))}
        <div ref={bottom} />
      </div>

      {data.canSend ? <Composer sel={sel} /> : null}
    </>
  );
}

function Bubble({ m, data }: { m: InboxMessage; data: InboxData }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(m.body);
  const time = formatDateTime(m.at, data.fmt, "h:mm a");

  if (m.channel === "internal") {
    return (
      <div className="mx-auto max-w-[80%] rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
        <p className="mb-0.5 flex items-center gap-1 text-[11px] font-medium">
          <StickyNote className="size-3" /> Internal note{m.user ? ` · ${m.user}` : ""} · {time}
        </p>
        <p className="whitespace-pre-wrap">{m.body}</p>
      </div>
    );
  }

  if (m.direction === "inbound") {
    return (
      <div className="flex">
        <div className="max-w-[75%] rounded-2xl rounded-bl-md bg-white px-3.5 py-2 text-sm text-ink shadow-sm ring-1 ring-slate-100">
          <p className="whitespace-pre-wrap">{m.body}</p>
          <p className="mt-1 text-[10px] text-ink-muted">{time}</p>
        </div>
      </div>
    );
  }

  const decide = (decision: "approve" | "decline") =>
    start(async () => {
      const r = await api<{ status: string; execution: { outcome?: string; reason?: string } | null }>(`/api/approvals/${m.approvalId}/decision`, "POST", {
        decision,
        edited_body: editing && draft !== m.body ? draft : undefined,
      });
      if (r) {
        const outcome = r.execution?.outcome;
        if (decision === "decline") toast.success("Declined. Nothing was sent.");
        else if (outcome === "executed" || !outcome) toast.success("Approved and sent.");
        else if (outcome === "queued_quiet_hours") toast.success("Approved. It goes out after quiet hours.");
        else toast.error(`Approved, but not sent: ${r.execution?.reason ?? outcome}`);
        router.refresh();
      }
    });

  if (m.status === "pending_approval") {
    return (
      <div className="flex justify-end">
        <div className="w-full max-w-[75%] rounded-2xl rounded-br-md border-2 border-dashed border-brand-ai/40 bg-white px-3.5 py-2.5 text-sm">
          <p className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-brand-ai">
            <Sparkles className="size-3" /> Waiting for your OK{m.agent ? ` · ${m.agent.name}` : ""}
          </p>
          {editing ? <Textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={3} /> : <p className="whitespace-pre-wrap text-ink">{m.body}</p>}
          {data.canApprove && m.approvalId ? (
            <div className="mt-2 flex flex-wrap justify-end gap-2">
              {!editing ? (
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
          ) : (
            <p className="mt-1 text-[11px] text-ink-muted">An owner or admin can approve this.</p>
          )}
        </div>
      </div>
    );
  }

  const ai = !!m.agent;
  return (
    <div className="group flex justify-end">
      <div
        className={cn(
          "relative max-w-[75%] rounded-2xl rounded-br-md px-3.5 py-2 text-sm text-white shadow-sm",
          m.status === "failed" ? "bg-red-500" : "bg-slate-900",
        )}
      >
        {ai ? (
          <span
            className="absolute -left-2 -top-2 flex size-5 items-center justify-center rounded-full bg-brand-ai text-[10px] text-white ring-2 ring-white"
            title={`Sent by ${m.agent!.name}`}
            aria-label={`Sent by ${m.agent!.name}`}
          >
            ✦
          </span>
        ) : null}
        <p className="whitespace-pre-wrap">{m.body}</p>
        <p className="mt-1 flex items-center justify-end gap-1 text-[10px] text-white/70">
          {ai ? <span className="hidden group-hover:inline">Sent by {m.agent!.name} ·</span> : m.user ? <span>{initials(m.user)} ·</span> : null}
          {m.status === "queued" && m.scheduledFor ? <span>Sends {formatDateTime(m.scheduledFor, data.fmt, "EEE h:mm a")} ·</span> : null}
          {time} <Ticks status={m.status} />
        </p>
        {m.status === "failed" && m.error ? <p className="mt-1 text-[11px] text-white/90">Not sent: {m.error}</p> : null}
      </div>
    </div>
  );
}

function Composer({ sel }: { sel: NonNullable<InboxData["selected"]> }) {
  const router = useRouter();
  const c = sel.contact;
  const options = useMemo(() => {
    const out: { value: string; label: string }[] = [];
    if (c?.phone && !c.smsOptedOut && !c.doNotContact) out.push({ value: "sms", label: "SMS" }, { value: "whatsapp", label: "WhatsApp" });
    if (c?.email && !c.emailOptedOut && !c.doNotContact) out.push({ value: "email", label: "Email" });
    return out;
  }, [c]);
  const defaultChannel = options.find((o) => o.value === sel.thread.channel)?.value ?? options[0]?.value ?? "";
  const [channel, setChannel] = useState(defaultChannel);
  const [body, setBody] = useState("");
  const [note, setNote] = useState(false);
  const [pauseAi, setPauseAi] = useState(true);
  const [busy, start] = useTransition();
  const blocked = !note && options.length === 0;

  const send = () =>
    start(async () => {
      if (!body.trim()) return;
      const r = await api(`/api/enquiries/${sel.thread.id}/messages`, "POST", {
        body,
        channel: note ? undefined : channel,
        internal_note: note,
        pause_ai: pauseAi,
      });
      if (r) {
        setBody("");
        router.refresh();
      }
    });

  return (
    <div className={cn("border-t border-slate-100 p-3", note && "bg-amber-50/60")}>
      {blocked ? <p className="mb-2 text-xs text-red-600">This contact opted out or has no address on file. You can still add an internal note.</p> : null}
      <Textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) send();
        }}
        rows={2}
        placeholder={note ? "Internal note (only your team sees this)" : `Reply to ${c?.name ?? "the customer"}…`}
        aria-label="Message"
      />
      <div className="mt-2 flex flex-wrap items-center gap-3 text-xs">
        {!note ? (
          <NativeSelect value={channel} onChange={(e) => setChannel(e.target.value)} className="h-8 w-auto py-0 text-xs" aria-label="Channel">
            {options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </NativeSelect>
        ) : null}
        <label className="inline-flex items-center gap-1.5 text-ink-muted">
          <input type="checkbox" checked={note} onChange={(e) => setNote(e.target.checked)} /> Internal note
        </label>
        {!note ? (
          <label className="inline-flex items-center gap-1.5 text-ink-muted">
            <input type="checkbox" checked={pauseAi} onChange={(e) => setPauseAi(e.target.checked)} /> Pause AI for this thread
          </label>
        ) : null}
        <Button size="sm" className="ml-auto" onClick={send} disabled={busy || !body.trim() || blocked}>
          <Send /> {note ? "Add note" : "Send"}
        </Button>
      </div>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-3 py-1 text-sm">
      <span className="text-ink-muted">{label}</span>
      <span className="text-right text-ink">{children}</span>
    </div>
  );
}

function Details({ data, sel, onClose }: { data: InboxData; sel: NonNullable<InboxData["selected"]>; onClose: () => void }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [bookOpen, setBookOpen] = useState(false);
  const c = sel.contact;
  const e = sel.enquiry;
  const won = sel.stages.find((s) => s.key === "won");
  const lost = sel.stages.find((s) => s.key === "lost");

  const move = (key: string) =>
    start(async () => {
      if (!e) return;
      const r = await setEnquiryStage(e.id, key);
      if (!r.ok) toast.error(r.error);
      else router.refresh();
    });

  return (
    <div className="space-y-5 p-4">
      <div className="flex items-start justify-between">
        <div>
          <p className="font-semibold text-ink">{c?.name ?? "Unknown"}</p>
          <p className="text-xs text-ink-muted">{c?.source ? `Came from ${c.source.replace(/_/g, " ")}` : null}</p>
        </div>
        <button className="rounded-full p-1 text-ink-muted hover:bg-slate-100 xl:hidden" onClick={onClose} aria-label="Close details">
          <X className="size-4" />
        </button>
      </div>

      <div className="divide-y divide-slate-50">
        <Row label="Phone">{c?.phone ?? "—"}</Row>
        <Row label="Email">{c?.email ? <span className="break-all">{c.email}</span> : "—"}</Row>
        <Row label="Address">{c?.address ?? "—"}</Row>
        <Row label="SMS">{c?.smsOptedOut ? <span className="text-red-600">Opted out</span> : c?.smsConsent ? "Consented" : "Replies only"}</Row>
        {c?.doNotContact ? <Row label="Contact">Do not contact</Row> : null}
      </div>

      {e ? (
        <div className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">Inquiry</p>
          <NativeSelect value={e.stageKey ?? ""} onChange={(ev) => move(ev.target.value)} disabled={busy || !data.canSend} aria-label="Stage">
            {sel.stages.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </NativeSelect>
          <div className="divide-y divide-slate-50">
            <Row label="Division">{e.division ?? "—"}</Row>
            <Row label="Estimated value">{e.valueCents ? formatMoney(e.valueCents, data.fmt) : "—"}</Row>
            <Row label="Qualified">{e.qualified === null ? "Not yet" : e.qualified ? "Yes" : "No"}</Row>
            <Row label="In service area">{e.inServiceArea === null ? "Unknown" : e.inServiceArea ? "Yes" : "No"}</Row>
            <Row label="Assigned">{sel.thread.agent?.name ?? "—"}</Row>
          </div>
          {e.answers.length ? (
            <div>
              <p className="mt-3 text-[11px] font-semibold uppercase tracking-wide text-ink-muted">Answers</p>
              <ul className="mt-1 space-y-1.5">
                {e.answers.map((a) => (
                  <li key={a.key} className="text-sm">
                    <p className="text-xs text-ink-muted">{a.label}</p>
                    <p className="text-ink">{a.value}</p>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}

      {data.canSend && c ? (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => setBookOpen(true)}>
            Book {data.siteVisit.toLowerCase()}
          </Button>
          {e && won ? (
            <Button size="sm" variant="outline" onClick={() => move(won.key)} disabled={busy}>
              Mark won
            </Button>
          ) : null}
          {e && lost ? (
            <Button size="sm" variant="outline" onClick={() => move(lost.key)} disabled={busy}>
              Mark lost
            </Button>
          ) : null}
          <Button size="sm" variant="ghost" asChild>
            <Link href={`/clients/${c.id}`}>Open contact</Link>
          </Button>
        </div>
      ) : null}

      {sel.appointments.length ? (
        <List title="Appointments" items={sel.appointments.map((a) => `${a.title} · ${formatDateTime(a.startsAt, data.fmt)} (${a.status})`)} />
      ) : null}
      {sel.quotes.length ? (
        <List title="Quotes" items={sel.quotes.map((q) => `${q.number} · ${formatMoney(q.totalCents, data.fmt)} (${statusText(q.status)})`)} />
      ) : null}
      {sel.jobs.length ? <List title="Jobs" items={sel.jobs.map((j) => `${j.title} (${statusText(j.status)})`)} /> : null}

      {c ? <BookDialog open={bookOpen} onOpenChange={setBookOpen} contactId={c.id} enquiryId={e?.id ?? null} label={data.siteVisit} /> : null}
    </div>
  );
}

function List({ title, items }: { title: string; items: string[] }) {
  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">{title}</p>
      <ul className="mt-1 space-y-1 text-sm text-ink">
        {items.map((i) => (
          <li key={i}>{i}</li>
        ))}
      </ul>
    </div>
  );
}

function BookDialog({
  open,
  onOpenChange,
  contactId,
  enquiryId,
  label,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  contactId: string;
  enquiryId: string | null;
  label: string;
}) {
  const router = useRouter();
  const [when, setWhen] = useState("");
  const [busy, start] = useTransition();
  const submit = () =>
    start(async () => {
      if (!when) return;
      // datetime-local is in the browser's timezone; send it with its offset.
      const local = new Date(when);
      const r = await bookVisit({ contactId, enquiryId, startsAt: local.toISOString(), minutes: 60 });
      if (!r.ok) toast.error(r.error);
      else {
        toast.success(`${label} booked`);
        onOpenChange(false);
        router.refresh();
      }
    });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={`Book a ${label.toLowerCase()}`} description="One hour, assigned to you.">
        <Label htmlFor="book-when">Date and time</Label>
        <Input id="book-when" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} className="mt-1" />
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={busy || !when}>
            Book
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
