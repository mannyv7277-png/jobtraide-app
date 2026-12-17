"use client";
import { TONE_OPTIONS } from "@/config/agents";
import { Field, Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { MODEL_TIER_OPTIONS } from "@/lib/ai/models";

export interface AgentForm {
  name: string;
  description: string;
  instructions: string;
  tone: string;
  model_tier: "fast" | "best" | "workspace_default";
  channels: { whatsapp: boolean; sms: boolean; email: boolean; voice: boolean };
}

const CHANNELS: [keyof AgentForm["channels"], string][] = [
  ["whatsapp", "WhatsApp"],
  ["sms", "SMS"],
  ["email", "Email"],
  ["voice", "AI Voice"],
];

export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-3">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">{title}</p>
      {children}
    </div>
  );
}

/** Identity, instructions, tone/model and channels: shared by the drawer and "+ New agent". */
export function AgentIdentityFields({ form, set, disabled }: { form: AgentForm; set: (patch: Partial<AgentForm>) => void; disabled?: boolean }) {
  return (
    <>
      <Section title="Identity">
        <Field label="Name" htmlFor="agent-name">
          <Input id="agent-name" value={form.name} onChange={(e) => set({ name: e.target.value })} disabled={disabled} />
        </Field>
        <Field label="What it does" htmlFor="agent-desc">
          <Textarea id="agent-desc" rows={2} value={form.description} onChange={(e) => set({ description: e.target.value })} disabled={disabled} />
        </Field>
      </Section>
      <Field label="Instructions" htmlFor="agent-instr" hint="Added to the agent's instructions. Plain words work best.">
        <Textarea id="agent-instr" rows={5} value={form.instructions} onChange={(e) => set({ instructions: e.target.value })} disabled={disabled} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Tone" htmlFor="agent-tone">
          <NativeSelect id="agent-tone" value={form.tone} onChange={(e) => set({ tone: e.target.value })} disabled={disabled}>
            {TONE_OPTIONS.map((t) => (
              <option key={t.key} value={t.key}>
                {t.label}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Model" htmlFor="agent-model">
          <NativeSelect
            id="agent-model"
            value={form.model_tier}
            onChange={(e) => set({ model_tier: e.target.value as AgentForm["model_tier"] })}
            disabled={disabled}
          >
            {MODEL_TIER_OPTIONS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </NativeSelect>
        </Field>
      </div>
      <Section title="Channels it can use">
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-100">
          {CHANNELS.map(([k, label]) => (
            <li key={k} className="flex items-center justify-between px-3 py-2 text-sm">
              {label}
              <Switch checked={form.channels[k]} onChange={(v) => set({ channels: { ...form.channels, [k]: v } })} disabled={disabled} label={label} />
            </li>
          ))}
        </ul>
      </Section>
    </>
  );
}
