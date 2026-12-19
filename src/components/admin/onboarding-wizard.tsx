"use client";
import Link from "next/link";
import { Check, ChevronLeft, ChevronRight } from "lucide-react";
import { useMemo, useState, useTransition } from "react";
import { createWorkspace, type CreateWorkspaceResult } from "@/app/admin/workspaces/actions";
import { BrandMark } from "@/components/shell/brand-mark";
import { Icon } from "@/components/shared/icon";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { Field, Input, NativeSelect } from "@/components/ui/input";
import { AGENT_DEFAULTS, TONE_OPTIONS } from "@/config/agents";
import { AUTOMATION_CATEGORIES, AUTOMATIONS } from "@/config/automations";
import { TRADE_PRESET_LIST, getTradePreset } from "@/config/trade-presets";
import type { Division, Terminology } from "@/config/trade-presets/types";
import type { NewWorkspaceInput } from "@/lib/admin/new-workspace";
import { DEFAULT_COLORS } from "@/lib/tenant/branding";
import { renderTemplate } from "@/lib/tenant/terminology";
import { cn } from "@/lib/utils";

const STEPS = ["Company", "Branding", "Locale", "Divisions", "Agents", "Automations", "Channels", "Review"];
const TIMEZONES = ["America/Los_Angeles", "America/Phoenix", "America/Denver", "America/Chicago", "America/New_York", "America/Anchorage", "Pacific/Honolulu"];

function presetDefaults(key: string) {
  const p = getTradePreset(key);
  return {
    divisions: p.divisions as Division[],
    terminology: p.terminology as Terminology,
    tone: p.default_agent_tone,
    enabled_automations: AUTOMATIONS.filter(
      (a) => (a.default_on === "preset_weather" ? p.weather_sensitive : a.default_on) && p.default_automations_on.includes(a.key),
    ).map((a) => a.key),
  };
}

export function OnboardingWizard() {
  const [step, setStep] = useState(0);
  const [pending, start] = useTransition();
  const [result, setResult] = useState<CreateWorkspaceResult | null>(null);
  const [form, setForm] = useState<NewWorkspaceInput>(() => ({
    name: "",
    slug: "",
    trade_preset: "general_contracting",
    owner_name: "",
    owner_email: "",
    branding: {
      app_subtitle: "Control center",
      logo_mark_url: "",
      sidebar_from: DEFAULT_COLORS.sidebar_from,
      sidebar_via: DEFAULT_COLORS.sidebar_via,
      sidebar_to: DEFAULT_COLORS.sidebar_to,
      primary: DEFAULT_COLORS.primary,
      accent: DEFAULT_COLORS.accent,
    },
    currency: "USD",
    timezone: "America/Los_Angeles",
    center_zip: "",
    radius_miles: 30,
    enabled_agents: AGENT_DEFAULTS.map((a) => a.key),
    seat_limit: 20,
    ...presetDefaults("general_contracting"),
  }));
  const set = <K extends keyof NewWorkspaceInput>(k: K, v: NewWorkspaceInput[K]) => setForm((f) => ({ ...f, [k]: v }));
  const setBrand = (k: keyof NewWorkspaceInput["branding"], v: string) => setForm((f) => ({ ...f, branding: { ...f.branding, [k]: v } }));

  const stepError = useMemo(() => {
    if (step === 0) {
      if (form.name.trim().length < 2) return "Add the company name.";
      if (!/^[a-z0-9-]{3,40}$/.test(form.slug)) return "Slug: 3-40 lowercase letters, numbers or dashes.";
      if (!form.owner_name.trim() || !/^\S+@\S+\.\S+$/.test(form.owner_email)) return "Add the owner's name and email.";
    }
    if (step === 2 && form.center_zip && !/^\d{5}$/.test(form.center_zip)) return "ZIP must be 5 digits.";
    if (step === 3 && form.divisions.length === 0) return "Add at least one division.";
    return null;
  }, [step, form]);

  if (result?.workspaceId) {
    const url = typeof window !== "undefined" && result.inviteUrl ? `${window.location.origin}${result.inviteUrl}` : result.inviteUrl;
    return (
      <Card className="mx-auto max-w-xl text-center">
        <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
          <Check className="size-6" />
        </span>
        <CardTitle className="mt-3">{form.name} is ready</CardTitle>
        <CardDescription className="mt-1">
          Agents, rules, pipeline stages and automations were provisioned. Send this invite link to {form.owner_email} (valid 14 days):
        </CardDescription>
        <code className="mt-3 block break-all rounded-xl bg-slate-50 p-3 text-sm">{url}</code>
        <Button asChild className="mt-4">
          <Link href="/admin/workspaces">Back to workspaces</Link>
        </Button>
      </Card>
    );
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[200px_1fr]">
      <ol className="flex gap-2 overflow-x-auto lg:flex-col">
        {STEPS.map((s, i) => (
          <li key={s}>
            <button
              type="button"
              onClick={() => i < step && setStep(i)}
              className={cn(
                "flex w-full items-center gap-2 whitespace-nowrap rounded-xl px-3 py-2 text-left text-sm",
                i === step ? "bg-slate-900 text-white" : i < step ? "text-ink hover:bg-white" : "text-ink-muted",
              )}
            >
              <span
                className={cn(
                  "flex size-5 items-center justify-center rounded-full text-[10px] font-semibold",
                  i < step ? "bg-brand-success text-white" : "bg-slate-200 text-slate-600",
                )}
              >
                {i < step ? <Check className="size-3" /> : i + 1}
              </span>
              {s}
            </button>
          </li>
        ))}
      </ol>

      <Card className="space-y-5">
        {step === 0 ? (
          <>
            <CardTitle>Company</CardTitle>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Company name" htmlFor="name">
                <Input
                  id="name"
                  value={form.name}
                  onChange={(e) => {
                    const name = e.target.value;
                    setForm((f) => ({ ...f, name, slug: f.slug && f.slug !== slugify(f.name) ? f.slug : slugify(name) }));
                  }}
                />
              </Field>
              <Field label="Slug (subdomain)" htmlFor="slug">
                <Input id="slug" value={form.slug} onChange={(e) => set("slug", e.target.value.toLowerCase())} />
              </Field>
              <Field label="Trade preset" htmlFor="preset">
                <NativeSelect
                  id="preset"
                  value={form.trade_preset}
                  onChange={(e) => setForm((f) => ({ ...f, trade_preset: e.target.value, ...presetDefaults(e.target.value) }))}
                >
                  {TRADE_PRESET_LIST.map((p) => (
                    <option key={p.key} value={p.key}>
                      {p.label}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
              <Field label="Seat limit" htmlFor="seats">
                <Input id="seats" type="number" min={1} value={form.seat_limit} onChange={(e) => set("seat_limit", Number(e.target.value))} />
              </Field>
              <Field label="Owner name" htmlFor="owner_name">
                <Input id="owner_name" value={form.owner_name} onChange={(e) => set("owner_name", e.target.value)} />
              </Field>
              <Field label="Owner email" htmlFor="owner_email" hint="Gets an invite link to join as owner.">
                <Input id="owner_email" type="email" value={form.owner_email} onChange={(e) => set("owner_email", e.target.value)} />
              </Field>
            </div>
          </>
        ) : null}

        {step === 1 ? (
          <div className="grid gap-5 md:grid-cols-[1fr_240px]">
            <div className="space-y-4">
              <CardTitle>Branding</CardTitle>
              <Field label="Subtitle" htmlFor="subtitle">
                <Input id="subtitle" value={form.branding.app_subtitle} onChange={(e) => setBrand("app_subtitle", e.target.value)} />
              </Field>
              <Field label="Logo mark URL" htmlFor="logo" hint="Optional. The owner can upload one later in Settings → Branding.">
                <Input id="logo" value={form.branding.logo_mark_url ?? ""} onChange={(e) => setBrand("logo_mark_url", e.target.value)} />
              </Field>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {(["sidebar_from", "sidebar_via", "sidebar_to", "primary", "accent"] as const).map((k) => (
                  <Field key={k} label={k.replace("_", " ")} htmlFor={k}>
                    <input
                      id={k}
                      type="color"
                      value={form.branding[k]}
                      onChange={(e) => setBrand(k, e.target.value)}
                      className="h-9 w-full cursor-pointer rounded-lg border border-slate-200"
                    />
                  </Field>
                ))}
              </div>
            </div>
            <div className="overflow-hidden rounded-2xl shadow-md">
              <div
                className="p-3 text-white"
                style={{ background: `linear-gradient(180deg, ${form.branding.sidebar_from}, ${form.branding.sidebar_via} 55%, ${form.branding.sidebar_to})` }}
              >
                <div className="flex items-center gap-2 rounded-xl bg-white/10 p-2">
                  <BrandMark branding={{ app_name: form.name || "New Co", logo_mark_url: form.branding.logo_mark_url || null }} size={30} />
                  <div>
                    <p className="text-sm font-semibold">{form.name || "Company name"}</p>
                    <p className="text-[11px] text-white/60">{form.branding.app_subtitle}</p>
                  </div>
                </div>
                <div className="mt-3 space-y-1 text-xs">
                  <p className="rounded-lg bg-white/20 px-2 py-1">Overview</p>
                  <p className="px-2 py-1 text-white/80">Clients</p>
                  <p className="px-2 py-1 text-white/80">Supervisor</p>
                </div>
              </div>
              <div className="flex gap-2 bg-[var(--page-bg)] p-3">
                <span className="rounded-full px-3 py-1 text-xs text-white" style={{ background: form.branding.primary }}>
                  Primary
                </span>
                <span className="rounded-full px-2 py-1 text-xs" style={{ background: `${form.branding.accent}22`, color: form.branding.accent }}>
                  ✦ AI
                </span>
              </div>
            </div>
          </div>
        ) : null}

        {step === 2 ? (
          <>
            <CardTitle>Locale & service area</CardTitle>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Currency" htmlFor="currency">
                <Input id="currency" value={form.currency} maxLength={3} onChange={(e) => set("currency", e.target.value.toUpperCase())} />
              </Field>
              <Field label="Timezone" htmlFor="tz">
                <NativeSelect id="tz" value={form.timezone} onChange={(e) => set("timezone", e.target.value)}>
                  {TIMEZONES.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </NativeSelect>
              </Field>
              <Field label="Service area center ZIP" htmlFor="zip">
                <Input id="zip" value={form.center_zip ?? ""} inputMode="numeric" onChange={(e) => set("center_zip", e.target.value)} />
              </Field>
              <Field label="Radius (miles)" htmlFor="radius">
                <Input id="radius" type="number" value={form.radius_miles} onChange={(e) => set("radius_miles", Number(e.target.value))} />
              </Field>
            </div>
          </>
        ) : null}

        {step === 3 ? (
          <>
            <div>
              <CardTitle>Divisions & terminology</CardTitle>
              <CardDescription className="mt-1">Prefilled from the {getTradePreset(form.trade_preset).label} preset. Edit freely.</CardDescription>
            </div>
            <div className="grid gap-5 md:grid-cols-2">
              <div className="space-y-2">
                {form.divisions.map((d, i) => (
                  <div key={i} className="flex gap-2">
                    <Input
                      value={d.label}
                      aria-label="Division"
                      onChange={(e) =>
                        set(
                          "divisions",
                          form.divisions.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)),
                        )
                      }
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        set(
                          "divisions",
                          form.divisions.filter((_, j) => j !== i),
                        )
                      }
                    >
                      Remove
                    </Button>
                  </div>
                ))}
                <Button type="button" variant="outline" size="sm" onClick={() => set("divisions", [...form.divisions, { key: "", label: "New division" }])}>
                  Add division
                </Button>
              </div>
              <div className="space-y-3">
                {(Object.keys(form.terminology) as (keyof Terminology)[]).map((k) => (
                  <Field key={k} label={k.replace("_", " ")} htmlFor={`t-${k}`}>
                    <Input id={`t-${k}`} value={form.terminology[k]} onChange={(e) => set("terminology", { ...form.terminology, [k]: e.target.value })} />
                  </Field>
                ))}
              </div>
            </div>
          </>
        ) : null}

        {step === 4 ? (
          <>
            <CardTitle>Agents</CardTitle>
            <Field label="Tone for all agents" htmlFor="tone">
              <NativeSelect id="tone" value={form.tone} onChange={(e) => set("tone", e.target.value)}>
                {TONE_OPTIONS.map((t) => (
                  <option key={t.key} value={t.key}>
                    {t.label}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <ul className="grid gap-2 sm:grid-cols-2">
              {AGENT_DEFAULTS.map((a) => (
                <li key={a.key}>
                  <label className="flex items-start gap-3 rounded-2xl border border-slate-100 p-3">
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked={form.enabled_agents.includes(a.key)}
                      onChange={(e) =>
                        set("enabled_agents", e.target.checked ? [...form.enabled_agents, a.key] : form.enabled_agents.filter((k) => k !== a.key))
                      }
                    />
                    <span>
                      <span className="block text-sm font-medium">{a.name}</span>
                      <span className="block text-xs text-ink-muted">{renderTemplate(a.description, form.terminology)}</span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </>
        ) : null}

        {step === 5 ? (
          <>
            <div>
              <CardTitle>Automations</CardTitle>
              <CardDescription className="mt-1">
                {form.enabled_automations.length} of {AUTOMATIONS.length} on. Defaults come from the trade preset.
              </CardDescription>
            </div>
            {AUTOMATION_CATEGORIES.map((c) => (
              <div key={c.key}>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">{c.label}</p>
                <ul className="grid gap-2 sm:grid-cols-2">
                  {AUTOMATIONS.filter((a) => a.category === c.key).map((a) => (
                    <li key={a.key}>
                      <label className="flex items-start gap-3 rounded-2xl border border-slate-100 p-3">
                        <input
                          type="checkbox"
                          className="mt-1"
                          checked={form.enabled_automations.includes(a.key)}
                          onChange={(e) =>
                            set(
                              "enabled_automations",
                              e.target.checked ? [...form.enabled_automations, a.key] : form.enabled_automations.filter((k) => k !== a.key),
                            )
                          }
                        />
                        <span className="flex size-7 shrink-0 items-center justify-center rounded-lg" style={{ background: `${a.color}1A`, color: a.color }}>
                          <Icon name={a.icon} className="size-3.5" />
                        </span>
                        <span className="text-sm font-medium">{renderTemplate(a.name, form.terminology)}</span>
                      </label>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </>
        ) : null}

        {step === 6 ? (
          <>
            <CardTitle>Channels</CardTitle>
            <p className="text-sm text-ink-muted">
              Twilio numbers, WhatsApp and the email sender are connected from the Integrations page (Phase 2). Until then the workspace runs in{" "}
              <strong>mock mode</strong>: messages are logged, never sent. You can skip this step.
            </p>
          </>
        ) : null}

        {step === 7 ? (
          <>
            <CardTitle>Review</CardTitle>
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              {[
                ["Company", `${form.name} (${form.slug})`],
                ["Trade", getTradePreset(form.trade_preset).label],
                ["Owner", `${form.owner_name} · ${form.owner_email}`],
                ["Locale", `${form.currency} · ${form.timezone}`],
                ["Service area", form.center_zip ? `${form.center_zip} + ${form.radius_miles} mi` : "Not set"],
                ["Divisions", form.divisions.map((d) => d.label).join(", ")],
                ["Agents", `${form.enabled_agents.length} of ${AGENT_DEFAULTS.length} on`],
                ["Automations", `${form.enabled_automations.length} of ${AUTOMATIONS.length} on`],
                ["Supervisor mode", "Ask before sending"],
              ].map(([k, v]) => (
                <div key={k} className="rounded-xl bg-slate-50 p-3">
                  <dt className="text-xs text-ink-muted">{k}</dt>
                  <dd className="mt-0.5 font-medium">{v}</dd>
                </div>
              ))}
            </dl>
            {result?.error ? <p className="text-sm text-red-600">{result.error}</p> : null}
          </>
        ) : null}

        <div className="flex items-center justify-between border-t border-slate-100 pt-4">
          <Button type="button" variant="outline" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0}>
            <ChevronLeft /> Back
          </Button>
          <div className="flex items-center gap-3">
            {stepError ? <p className="text-sm text-red-600">{stepError}</p> : null}
            {step < STEPS.length - 1 ? (
              <Button type="button" onClick={() => setStep((s) => s + 1)} disabled={!!stepError}>
                Next <ChevronRight />
              </Button>
            ) : (
              <Button type="button" disabled={pending} onClick={() => start(async () => setResult(await createWorkspace(form)))}>
                {pending ? "Creating…" : "Create workspace"}
              </Button>
            )}
          </div>
        </div>
      </Card>
    </div>
  );
}

function slugify(s: string) {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
}
