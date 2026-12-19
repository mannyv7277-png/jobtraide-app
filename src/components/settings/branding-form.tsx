"use client";
import { useActionState, useEffect, useState } from "react";
import { toast } from "sonner";
import { updateBranding, uploadLogo } from "@/app/(dashboard)/settings/actions";
import { BrandMark } from "@/components/shell/brand-mark";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Field, Input, NativeSelect } from "@/components/ui/input";
import type { BrandingColors, Branding } from "@/lib/tenant/types";

type Resolved = Branding & {
  app_name: string;
  app_subtitle: string;
  colors: BrandingColors;
  radius: string;
  show_powered_by: boolean;
  powered_by_label: string;
};

const COLOR_FIELDS: { key: keyof BrandingColors; label: string }[] = [
  { key: "sidebar_from", label: "Sidebar top" },
  { key: "sidebar_via", label: "Sidebar middle" },
  { key: "sidebar_to", label: "Sidebar bottom" },
  { key: "primary", label: "Primary" },
  { key: "accent", label: "Accent / AI badge" },
];

export function BrandingForm({ branding, disabled }: { branding: Resolved; disabled: boolean }) {
  const [state, action, pending] = useActionState(updateBranding, undefined);
  const [uploadState, uploadAction, uploading] = useActionState(uploadLogo, undefined);
  const [b, setB] = useState(branding);
  useEffect(() => {
    if (state?.ok) toast.success("Branding saved");
  }, [state]);
  useEffect(() => {
    if (uploadState?.url) setB((x) => ({ ...x, logo_mark_url: uploadState.url }));
    if (uploadState?.error) toast.error(uploadState.error);
  }, [uploadState]);
  const setColor = (k: keyof BrandingColors, v: string) => setB((x) => ({ ...x, colors: { ...x.colors, [k]: v } }));

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
      <div className="space-y-5">
        <form action={action}>
          <fieldset disabled={disabled} className="space-y-5">
            <Card className="space-y-4">
              <CardTitle>Name & logo</CardTitle>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="App name" htmlFor="app_name">
                  <Input id="app_name" name="app_name" value={b.app_name} onChange={(e) => setB({ ...b, app_name: e.target.value })} required />
                </Field>
                <Field label="Subtitle" htmlFor="app_subtitle">
                  <Input id="app_subtitle" name="app_subtitle" value={b.app_subtitle} onChange={(e) => setB({ ...b, app_subtitle: e.target.value })} />
                </Field>
              </div>
              <Field label="Logo mark URL" htmlFor="logo_mark_url" hint="Square mark shown in the sidebar. Upload one below or paste a URL.">
                <Input id="logo_mark_url" name="logo_mark_url" value={b.logo_mark_url ?? ""} onChange={(e) => setB({ ...b, logo_mark_url: e.target.value })} />
              </Field>
              <input type="hidden" name="logo_url" value={b.logo_url ?? ""} />
            </Card>
            <Card className="space-y-4">
              <CardTitle>Colors</CardTitle>
              <div className="grid gap-4 sm:grid-cols-2">
                {COLOR_FIELDS.map((f) => (
                  <Field key={f.key} label={f.label} htmlFor={f.key}>
                    <div className="flex gap-2">
                      <input
                        type="color"
                        aria-label={f.label}
                        value={b.colors[f.key]}
                        onChange={(e) => setColor(f.key, e.target.value)}
                        className="h-9 w-12 cursor-pointer rounded-lg border border-slate-200 bg-white"
                      />
                      <Input id={f.key} name={f.key} value={b.colors[f.key]} onChange={(e) => setColor(f.key, e.target.value)} />
                    </div>
                  </Field>
                ))}
                <Field label="Corner radius" htmlFor="radius">
                  <NativeSelect id="radius" name="radius" value={b.radius} onChange={(e) => setB({ ...b, radius: e.target.value })}>
                    {["8px", "12px", "16px", "20px"].map((r) => (
                      <option key={r}>{r}</option>
                    ))}
                  </NativeSelect>
                </Field>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="show_powered_by" checked={b.show_powered_by} onChange={(e) => setB({ ...b, show_powered_by: e.target.checked })} />
                Show &quot;{b.powered_by_label}&quot;
              </label>
            </Card>
            <div className="flex items-center justify-end gap-3">
              {state?.error ? <p className="text-sm text-red-600">{state.error}</p> : null}
              <Button type="submit" disabled={pending}>
                Save branding
              </Button>
            </div>
          </fieldset>
        </form>
        {!disabled ? (
          <Card>
            <CardTitle>Upload logo mark</CardTitle>
            <form action={uploadAction} className="mt-3 flex flex-wrap items-center gap-3">
              <input type="file" name="file" accept="image/png,image/svg+xml,image/jpeg,image/webp" className="text-sm" />
              <Button type="submit" variant="outline" disabled={uploading}>
                Upload
              </Button>
              <p className="w-full text-xs text-ink-muted">After uploading, press Save branding to apply it.</p>
            </form>
          </Card>
        ) : null}
      </div>

      {/* Live preview */}
      <div className="lg:sticky lg:top-20 lg:self-start">
        <p className="mb-2 text-xs font-medium uppercase tracking-wide text-ink-muted">Preview</p>
        <div className="overflow-hidden shadow-lg" style={{ borderRadius: b.radius }}>
          <div
            className="p-4 text-white"
            style={{ background: `linear-gradient(180deg, ${b.colors.sidebar_from} 0%, ${b.colors.sidebar_via} 55%, ${b.colors.sidebar_to} 100%)` }}
          >
            <div className="flex items-center gap-3 rounded-2xl bg-white/10 p-2.5">
              <BrandMark branding={b} size={36} />
              <div>
                <p className="text-sm font-semibold">{b.app_name}</p>
                <p className="text-xs text-white/60">{b.app_subtitle}</p>
              </div>
            </div>
            <div className="mt-4 space-y-1 text-sm">
              <p className="rounded-xl bg-white/20 px-2.5 py-1.5">Overview</p>
              <p className="px-2.5 py-1.5 text-white/80">Inquiries</p>
              <p className="px-2.5 py-1.5 text-white/80">Supervisor</p>
            </div>
          </div>
          <div className="space-y-3 bg-[var(--page-bg)] p-4">
            <div className="bg-white p-3" style={{ borderRadius: b.radius }}>
              <p className="text-xs text-ink-muted">Contract value won</p>
              <div className="mt-2 flex h-16 items-end gap-1.5">
                {[40, 55, 45, 70, 60, 90].map((h, i) => (
                  <span key={i} className="flex-1 rounded-t-md" style={{ height: `${h}%`, background: i === 5 ? b.colors.primary : `${b.colors.primary}66` }} />
                ))}
              </div>
            </div>
            <span className="inline-flex rounded-full px-3 py-1.5 text-xs font-medium text-white" style={{ background: b.colors.primary }}>
              Primary button
            </span>{" "}
            <span className="inline-flex rounded-full px-2 py-0.5 text-xs font-medium" style={{ background: `${b.colors.accent}1A`, color: b.colors.accent }}>
              ✦ AI
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
