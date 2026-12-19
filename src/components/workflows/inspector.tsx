"use client";
import { Plus, Trash2 } from "lucide-react";
import { Input, Label } from "@/components/ui/input";
import { CONDITION_OPS, CRM_ACTIONS, TRIGGER_TYPES, type NodeType } from "@/lib/workflows/schema";
import type { BuilderAgent, LabelVars } from "./builder";

type Data = { label: string; subtitle?: string; config: Record<string, unknown>; status?: string };

const sel = "w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm disabled:opacity-60";
const area = "w-full rounded-xl border border-slate-200 px-3 py-2 text-sm disabled:opacity-60";

const OP_LABEL: Record<string, string> = {
  gt: "is more than",
  gte: "is at least",
  lt: "is less than",
  lte: "is at most",
  eq: "equals",
  neq: "is not",
  in: "is one of",
  is_true: "is yes",
  is_false: "is no",
  exists: "is set",
};
const CRM_LABEL: Record<string, string> = {
  create_contact: "Create contact",
  create_enquiry: "Create inquiry (CRM card)",
  set_stage: "Move to stage",
  add_tag: "Add tag",
  create_task: "Create task",
  notify: "Notify the team",
  assign_agent: "Assign an agent",
  propose_late_fee: "Propose a late fee (needs your OK)",
  mark_sent: "Mark as sent",
};
const FIELD_HINTS = [
  "enquiry.budget_cents",
  "enquiry.estimated_value_cents",
  "enquiry.in_service_area",
  "enquiry.qualified",
  "contact.type",
  "thread.replied_since_start",
  "quote.status",
  "invoice.status",
  "job.weather_sensitive",
  "supplier_quote.flagged",
  "review.rating",
];

function Row({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <div className="space-y-1">
      <Label>{label}</Label>
      {children}
      {hint ? <p className="text-xs text-ink-muted">{hint}</p> : null}
    </div>
  );
}

/** Step settings (spec 9.6 inspector). Writes straight into the node's config. */
export function Inspector({
  type,
  data,
  agents,
  stages,
  vars,
  disabled,
  onChange,
}: {
  type: NodeType;
  data: Data;
  agents: BuilderAgent[];
  stages: { key: string; label: string }[];
  vars: LabelVars;
  disabled: boolean;
  onChange: (d: Data) => void;
}) {
  const cfg = data.config ?? {};
  const params = (cfg.params ?? {}) as Record<string, unknown>;
  const set = (patch: Record<string, unknown>) => onChange({ ...data, config: { ...cfg, ...patch } });
  const setParams = (patch: Record<string, unknown>) => set({ params: { ...params, ...patch } });
  const str = (v: unknown) => (v == null ? "" : String(v));
  const agentSelect = (value: unknown, onPick: (k: string) => void, allowNone = false) => (
    <select className={sel} disabled={disabled} value={str(value)} onChange={(e) => onPick(e.target.value)}>
      {allowNone && <option value="">Workflow&apos;s agent</option>}
      {agents.map((a) => (
        <option key={a.key} value={a.key}>
          {a.name}
        </option>
      ))}
    </select>
  );

  return (
    <fieldset disabled={disabled} className="space-y-4">
      <Row label="Name">
        <Input value={data.label} onChange={(e) => onChange({ ...data, label: e.target.value })} />
      </Row>
      <Row label="Subtitle" hint={type === "condition" ? `{{budget_threshold}} shows as ${vars.budget_threshold}` : undefined}>
        <Input value={data.subtitle ?? ""} onChange={(e) => onChange({ ...data, subtitle: e.target.value })} />
      </Row>

      {type === "trigger" && (
        <>
          <Row label="Starts when">
            <select className={sel} value={str(cfg.trigger_type)} onChange={(e) => set({ trigger_type: e.target.value })}>
              {Object.entries(TRIGGER_TYPES).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
          </Row>
          {cfg.trigger_type === "lead_received" && (
            <Row label="Lead sources" hint="None ticked means every source">
              <div className="flex flex-wrap gap-3 text-sm">
                {["website", "meta", "google"].map((s) => {
                  const list = (cfg.sources as string[] | undefined) ?? [];
                  return (
                    <label key={s} className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={list.includes(s)}
                        onChange={(e) => set({ sources: e.target.checked ? [...list, s] : list.filter((x) => x !== s) })}
                      />
                      {s === "meta" ? "Meta" : s === "google" ? "Google" : "Website"}
                    </label>
                  );
                })}
              </div>
            </Row>
          )}
          {cfg.trigger_type === "inbound_message" && (
            <Row label="Channels" hint="None ticked means every channel">
              <div className="flex flex-wrap gap-3 text-sm">
                {["sms", "whatsapp", "email"].map((s) => {
                  const list = (cfg.channels as string[] | undefined) ?? [];
                  return (
                    <label key={s} className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={list.includes(s)}
                        onChange={(e) => set({ channels: e.target.checked ? [...list, s] : list.filter((x) => x !== s) })}
                      />
                      {s === "sms" ? "SMS" : s === "whatsapp" ? "WhatsApp" : "Email"}
                    </label>
                  );
                })}
              </div>
            </Row>
          )}
        </>
      )}

      {type === "crm_action" && (
        <>
          <Row label="Action">
            <select className={sel} value={str(cfg.action)} onChange={(e) => set({ action: e.target.value, params: {} })}>
              {CRM_ACTIONS.map((a) => (
                <option key={a} value={a}>
                  {CRM_LABEL[a]}
                </option>
              ))}
            </select>
          </Row>
          {(cfg.action === "create_enquiry" || cfg.action === "set_stage") && (
            <Row label="Stage">
              <select className={sel} value={str(params.stage_key)} onChange={(e) => setParams({ stage_key: e.target.value })}>
                <option value="">Keep current</option>
                {stages.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.label}
                  </option>
                ))}
              </select>
            </Row>
          )}
          {cfg.action === "add_tag" && (
            <Row label="Tag">
              <Input value={str(params.tag)} onChange={(e) => setParams({ tag: e.target.value })} />
            </Row>
          )}
          {(cfg.action === "create_task" || cfg.action === "notify") && (
            <>
              <Row label="Title">
                <Input value={str(params.title)} onChange={(e) => setParams({ title: e.target.value })} />
              </Row>
              {cfg.action === "notify" ? (
                <Row label="Details">
                  <textarea className={area} rows={3} value={str(params.body)} onChange={(e) => setParams({ body: e.target.value })} />
                </Row>
              ) : (
                <Row label="Priority">
                  <select className={sel} value={str(params.priority) || "normal"} onChange={(e) => setParams({ priority: e.target.value })}>
                    {["low", "normal", "high", "urgent"].map((p) => (
                      <option key={p}>{p}</option>
                    ))}
                  </select>
                </Row>
              )}
            </>
          )}
          {cfg.action === "assign_agent" && <Row label="Agent">{agentSelect(params.agent_key, (k) => setParams({ agent_key: k }))}</Row>}
          {cfg.action === "mark_sent" && (
            <Row label="What was sent">
              <select className={sel} value={str(params.entity)} onChange={(e) => setParams({ entity: e.target.value })}>
                {["appointment", "job_update", "invoice", "receipt", "review"].map((p) => (
                  <option key={p} value={p}>
                    {p.replace("_", " ")}
                  </option>
                ))}
              </select>
            </Row>
          )}
        </>
      )}

      {type === "ai_agent" && (
        <>
          <Row label="Agent">{agentSelect(cfg.agent_key, (k) => set({ agent_key: k }))}</Row>
          <Row label="Goal">
            <Input value={str(cfg.goal)} onChange={(e) => set({ goal: e.target.value })} />
          </Row>
          <Row label="Mode" hint="Qualify waits (up to the timeout) for the conversation to qualify the lead before moving on">
            <select className={sel} value={str(cfg.mode) || "qualify"} onChange={(e) => set({ mode: e.target.value })}>
              <option value="qualify">Qualify, then continue</option>
              <option value="reply">Reply once and continue</option>
            </select>
          </Row>
          <Row label="Extra instructions (optional)">
            <textarea className={area} rows={3} value={str(cfg.prompt_override)} onChange={(e) => set({ prompt_override: e.target.value })} />
          </Row>
        </>
      )}

      {type === "condition" && (
        <>
          <Row label="Match">
            <select className={sel} value={str(cfg.logic) || "and"} onChange={(e) => set({ logic: e.target.value })}>
              <option value="and">All of these</option>
              <option value="or">Any of these</option>
            </select>
          </Row>
          <datalist id="field-hints">
            {FIELD_HINTS.map((f) => (
              <option key={f} value={f} />
            ))}
          </datalist>
          {((cfg.clauses as { field: string; op: string; value?: unknown }[] | undefined) ?? []).map((c, i, all) => (
            <div key={i} className="space-y-1.5 rounded-xl border border-slate-200 p-2">
              <Input
                list="field-hints"
                value={c.field}
                placeholder="Field, e.g. enquiry.estimated_value_cents"
                onChange={(e) => set({ clauses: all.map((x, k) => (k === i ? { ...x, field: e.target.value } : x)) })}
              />
              <div className="flex gap-1.5">
                <select className={sel} value={c.op} onChange={(e) => set({ clauses: all.map((x, k) => (k === i ? { ...x, op: e.target.value } : x)) })}>
                  {CONDITION_OPS.map((o) => (
                    <option key={o} value={o}>
                      {OP_LABEL[o]}
                    </option>
                  ))}
                </select>
                {!["is_true", "is_false", "exists"].includes(c.op) && (
                  <Input
                    value={str(c.value)}
                    placeholder="Value"
                    onChange={(e) => set({ clauses: all.map((x, k) => (k === i ? { ...x, value: e.target.value } : x)) })}
                  />
                )}
                <button
                  type="button"
                  aria-label="Remove rule"
                  className="px-1 text-ink-muted hover:text-red-600"
                  onClick={() => set({ clauses: all.filter((_, k) => k !== i) })}
                >
                  <Trash2 className="size-4" />
                </button>
              </div>
            </div>
          ))}
          <button
            type="button"
            className="flex items-center gap-1 text-sm text-ink-muted hover:text-ink"
            onClick={() => set({ clauses: [...((cfg.clauses as unknown[]) ?? []), { field: "", op: "eq", value: "" }] })}
          >
            <Plus className="size-4" /> Add rule
          </button>
          <p className="text-xs text-ink-muted">
            Money is in cents. {"{{workspace.budget_threshold_cents}}"} is your budget threshold ({vars.budget_threshold}).
          </p>
        </>
      )}

      {type === "calendar_action" && (
        <>
          <Row label="Action">
            <select className={sel} value={str(cfg.action) || "offer_slots"} onChange={(e) => set({ action: e.target.value })}>
              <option value="offer_slots">Book the next open slot</option>
              <option value="reschedule">Move to the next working day</option>
            </select>
          </Row>
          <Row label="Length (minutes)">
            <Input
              type="number"
              min={15}
              step={15}
              value={str(cfg.duration_minutes ?? 60)}
              onChange={(e) => set({ duration_minutes: Number(e.target.value) })}
            />
          </Row>
          {cfg.action === "reschedule" && (
            <div className="space-y-1.5 text-sm">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={!!cfg.require_approval} onChange={(e) => set({ require_approval: e.target.checked })} /> Ask me first
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={!!cfg.notify_client} onChange={(e) => set({ notify_client: e.target.checked })} /> Tell the client once it moves
              </label>
            </div>
          )}
        </>
      )}

      {type === "channel_action" && (
        <>
          <Row label="Channel" hint="Preferred uses the contact's channel and only ones they've agreed to">
            <select className={sel} value={str(cfg.channel) || "preferred"} onChange={(e) => set({ channel: e.target.value })}>
              <option value="preferred">Their preferred channel</option>
              <option value="sms">SMS</option>
              <option value="whatsapp">WhatsApp</option>
              <option value="email">Email</option>
            </select>
          </Row>
          <Row
            label="Message"
            hint="Placeholders: {{contact.first_name}}, {{workspace.name}}, {{terminology.site_visit}}, {{appointment.date}}, {{invoice.balance}}"
          >
            <textarea className={area} rows={5} value={str(cfg.template)} onChange={(e) => set({ template: e.target.value })} />
          </Row>
          <Row label="Sent by">{agentSelect(cfg.agent_key, (k) => set({ agent_key: k || undefined }), true)}</Row>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={!!cfg.marketing} onChange={(e) => set({ marketing: e.target.checked })} /> Marketing message (needs marketing
            consent)
          </label>
        </>
      )}

      {type === "wait" && (
        <>
          <Row label="Wait for">
            <select
              className={sel}
              value={cfg.until === "event" ? "event" : "time"}
              onChange={(e) =>
                set(
                  e.target.value === "event"
                    ? { until: "event", event: "lead/qualified", timeout: "2d" }
                    : { until: undefined, duration: cfg.duration ?? "1d" },
                )
              }
            >
              <option value="time">A set time</option>
              <option value="event">The lead to be qualified</option>
            </select>
          </Row>
          {cfg.until === "event" ? (
            <Row label="Give up after" hint="e.g. 2d, 12h">
              <Input value={str(cfg.timeout)} onChange={(e) => set({ timeout: e.target.value })} />
            </Row>
          ) : (
            <Row label="Duration" hint="e.g. 30m, 24h, 2d, 1w">
              <Input value={str(cfg.duration)} onChange={(e) => set({ duration: e.target.value })} />
            </Row>
          )}
        </>
      )}

      {type === "approval" && (
        <>
          <Row label="Question for you">
            <Input value={str(cfg.title)} onChange={(e) => set({ title: e.target.value })} />
          </Row>
          <Row label="Context">
            <textarea className={area} rows={3} value={str(cfg.summary)} onChange={(e) => set({ summary: e.target.value })} />
          </Row>
        </>
      )}

      {type === "handoff" && (
        <>
          <Row label="Hand to">
            <select
              className={sel}
              value={cfg.target === "human" ? "human" : str(cfg.agent_key)}
              onChange={(e) =>
                e.target.value === "human" ? set({ target: "human", agent_key: undefined }) : set({ target: undefined, agent_key: e.target.value })
              }
            >
              {agents.map((a) => (
                <option key={a.key} value={a.key}>
                  {a.name}
                </option>
              ))}
              <option value="human">A person on the team</option>
            </select>
          </Row>
          <Row label="Reason">
            <Input value={str(cfg.reason)} onChange={(e) => set({ reason: e.target.value })} />
          </Row>
        </>
      )}

      {(type === "sub_model" || type === "sub_memory" || type === "sub_tool") && (
        <p className="text-sm text-ink-muted">
          Connect this to an AI Agent&apos;s {type.replace("sub_", "").toUpperCase()} port. The agent&apos;s own settings decide the model and tools.
        </p>
      )}
    </fieldset>
  );
}
