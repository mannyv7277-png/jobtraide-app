"use client";
import { Dialog as D } from "radix-ui";
import { Check, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { Icon } from "@/components/shared/icon";
import { Button } from "@/components/ui/button";
import { Field, Input, NativeSelect } from "@/components/ui/input";
import { api } from "@/lib/api/client";
import { AgentIdentityFields, Section, type AgentForm } from "./agent-fields";
import type { BoardAgent } from "./supervisor-board";

interface DrawerForm extends AgentForm {
  handoff_condition: string;
  max_unanswered_messages: number;
  working_hours: { mode: "24_7" | "business" | "custom"; start?: string; end?: string; days?: number[] };
}

function toForm(a: BoardAgent): DrawerForm {
  return {
    name: a.name,
    description: a.description ?? "",
    instructions: a.instructions ?? "",
    tone: a.tone,
    model_tier: a.modelTier,
    channels: a.channels ?? { whatsapp: true, sms: true, email: true, voice: false },
    handoff_condition: a.handoffCondition ?? a.handoffOptions[0] ?? "",
    max_unanswered_messages: a.maxUnanswered,
    working_hours: a.workingHours ?? { mode: "24_7" },
  };
}

/** Screen 5: agent settings slide-over. */
export function AgentDrawer({ agent, canManage, onClose }: { agent: BoardAgent | null; canManage: boolean; onClose: () => void }) {
  const router = useRouter();
  const [form, setForm] = useState<DrawerForm | null>(agent ? toForm(agent) : null);
  const [busy, start] = useTransition();
  useEffect(() => setForm(agent ? toForm(agent) : null), [agent]);
  const set = (patch: Partial<DrawerForm>) => setForm((f) => (f ? { ...f, ...patch } : f));
  const paused = agent?.status === "paused";

  const save = () =>
    start(async () => {
      if (!agent || !form) return;
      const r = await api(`/api/agents/${agent.id}`, "PATCH", {
        ...form,
        description: form.description || null,
        instructions: form.instructions || null,
        handoff_condition: form.handoff_condition || null,
        working_hours:
          form.working_hours.mode === "custom"
            ? { start: "08:00", end: "18:00", days: [1, 2, 3, 4, 5], ...form.working_hours }
            : { mode: form.working_hours.mode },
      });
      if (r) {
        toast.success(`${form.name} saved`);
        router.refresh();
        onClose();
      }
    });

  const togglePause = () =>
    start(async () => {
      if (!agent) return;
      const r = await api(`/api/agents/${agent.id}/pause`, "POST", { paused: !paused });
      if (r) {
        toast.success(paused ? `${agent.name} resumed` : `${agent.name} paused`);
        router.refresh();
        onClose();
      }
    });

  const handoffOptions = agent ? Array.from(new Set([...agent.handoffOptions, ...(agent.handoffCondition ? [agent.handoffCondition] : [])])) : [];

  return (
    <D.Root open={!!agent} onOpenChange={(o) => !o && onClose()}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-50 bg-slate-950/30" />
        <D.Content className="fixed inset-y-0 right-0 z-50 flex w-[420px] max-w-[100vw] flex-col bg-white shadow-xl focus:outline-none">
          {agent && form ? (
            <>
              <div className="flex items-start gap-3 border-b border-slate-100 p-5">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-xl" style={{ background: `${agent.color}1A`, color: agent.color }}>
                  <Icon name={agent.icon ?? "bot"} className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <D.Title className="truncate text-lg font-semibold text-ink">{agent.name}</D.Title>
                  <D.Description className="text-xs text-ink-muted">{agent.doneToday} tasks done today · reports to the Supervisor</D.Description>
                </div>
                <D.Close className="rounded-full p-1 text-ink-muted hover:bg-slate-100" aria-label="Close">
                  <X className="size-4" />
                </D.Close>
              </div>

              <div className="flex-1 space-y-5 overflow-y-auto p-5">
                <AgentIdentityFields form={form} set={set} disabled={!canManage} />

                <Section title="Workflows it runs">
                  {agent.workflows.length === 0 ? <p className="text-sm text-ink-muted">None linked yet.</p> : null}
                  <ul className="space-y-1.5">
                    {agent.workflows.map((w) => (
                      <li key={w.id}>
                        <Link href="/automations" className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-slate-50">
                          <Icon name={w.icon ?? "workflow"} className="size-4 text-ink-muted" />
                          <span className="flex-1 truncate">{w.name}</span>
                          <span className={w.enabled ? "text-xs text-emerald-600" : "text-xs text-ink-muted"}>{w.enabled ? "On" : "Off"}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </Section>

                <Section title="Hand-off rules">
                  <Field label="Hand to a person when" htmlFor="agent-handoff">
                    <NativeSelect
                      id="agent-handoff"
                      value={form.handoff_condition}
                      onChange={(e) => set({ handoff_condition: e.target.value })}
                      disabled={!canManage}
                    >
                      {handoffOptions.map((o) => (
                        <option key={o} value={o}>
                          {o}
                        </option>
                      ))}
                    </NativeSelect>
                  </Field>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Max messages without reply" htmlFor="agent-max">
                      <Input
                        id="agent-max"
                        type="number"
                        min={1}
                        max={10}
                        value={form.max_unanswered_messages}
                        onChange={(e) => set({ max_unanswered_messages: Math.max(1, Math.min(10, Number(e.target.value) || 1)) })}
                        disabled={!canManage}
                      />
                    </Field>
                    <Field label="Working hours" htmlFor="agent-hours">
                      <NativeSelect
                        id="agent-hours"
                        value={form.working_hours.mode}
                        onChange={(e) => set({ working_hours: { ...form.working_hours, mode: e.target.value as DrawerForm["working_hours"]["mode"] } })}
                        disabled={!canManage}
                      >
                        <option value="24_7">24/7</option>
                        <option value="business">Business hours</option>
                        <option value="custom">Custom</option>
                      </NativeSelect>
                    </Field>
                  </div>
                  {form.working_hours.mode === "custom" ? (
                    <div className="grid grid-cols-2 gap-3">
                      <Field label="From" htmlFor="agent-from">
                        <Input
                          id="agent-from"
                          type="time"
                          value={form.working_hours.start ?? "08:00"}
                          onChange={(e) => set({ working_hours: { ...form.working_hours, start: e.target.value } })}
                        />
                      </Field>
                      <Field label="To" htmlFor="agent-to">
                        <Input
                          id="agent-to"
                          type="time"
                          value={form.working_hours.end ?? "18:00"}
                          onChange={(e) => set({ working_hours: { ...form.working_hours, end: e.target.value } })}
                        />
                      </Field>
                    </div>
                  ) : null}
                </Section>
              </div>

              {canManage ? (
                <div className="flex gap-2 border-t border-slate-100 p-4">
                  <Button variant="outline" onClick={togglePause} disabled={busy}>
                    {paused ? "Resume agent" : "Pause agent"}
                  </Button>
                  <Button className="flex-1" onClick={save} disabled={busy || !form.name.trim()}>
                    <Check /> Save agent
                  </Button>
                </div>
              ) : null}
            </>
          ) : null}
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
