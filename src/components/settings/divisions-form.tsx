"use client";
import { Plus, Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { updateDivisions } from "@/app/(dashboard)/settings/actions";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { DIVISION_COLORS } from "@/config/trade-presets/common";
import type { Division, Terminology } from "@/config/trade-presets/types";

const TERMS: { key: keyof Terminology; label: string }[] = [
  { key: "site_visit", label: "First visit" },
  { key: "job", label: "Job" },
  { key: "field_team", label: "Field team" },
  { key: "quote", label: "Quote" },
  { key: "customer", label: "Customer" },
];

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 60);

export function DivisionsForm({ divisions, terminology, disabled }: { divisions: Division[]; terminology: Terminology; disabled: boolean }) {
  const [rows, setRows] = useState(divisions);
  const [terms, setTerms] = useState(terminology);
  const [pending, start] = useTransition();

  const save = () =>
    start(async () => {
      // Keep existing keys so historical data stays linked; new rows get a key from their label.
      const res = await updateDivisions({ divisions: rows.map((r) => ({ ...r, key: r.key || slug(r.label) })), terminology: terms });
      if (res?.error) toast.error(res.error);
      else toast.success("Saved");
    });

  return (
    <fieldset disabled={disabled} className="grid gap-5 lg:grid-cols-2">
      <Card>
        <CardTitle>Divisions</CardTitle>
        <CardDescription className="mt-1">Service lines used in charts, enquiries and jobs.</CardDescription>
        <ul className="mt-4 space-y-2">
          {rows.map((d, i) => (
            <li key={i} className="flex items-center gap-2">
              <input
                type="color"
                aria-label="Color"
                value={d.color ?? DIVISION_COLORS[i % DIVISION_COLORS.length]}
                onChange={(e) => setRows(rows.map((r, j) => (j === i ? { ...r, color: e.target.value } : r)))}
                className="h-9 w-10 shrink-0 cursor-pointer rounded-lg border border-slate-200"
              />
              <Input
                value={d.label}
                aria-label="Division name"
                onChange={(e) => setRows(rows.map((r, j) => (j === i ? { ...r, label: e.target.value } : r)))}
              />
              <label className="flex shrink-0 items-center gap-1 text-xs text-ink-muted" title="Weather-sensitive work">
                <input
                  type="checkbox"
                  checked={!!d.weather_sensitive}
                  onChange={(e) => setRows(rows.map((r, j) => (j === i ? { ...r, weather_sensitive: e.target.checked } : r)))}
                />
                Outdoor
              </label>
              <Button type="button" variant="ghost" size="icon" aria-label="Remove" onClick={() => setRows(rows.filter((_, j) => j !== i))}>
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="mt-3"
          onClick={() => setRows([...rows, { key: "", label: "New division", color: DIVISION_COLORS[rows.length % DIVISION_COLORS.length] }])}
        >
          <Plus /> Add division
        </Button>
      </Card>
      <Card className="space-y-4">
        <div>
          <CardTitle>Terminology</CardTitle>
          <CardDescription className="mt-1">The words your team and customers use. Shown across the app and by the AI agents.</CardDescription>
        </div>
        {TERMS.map((t) => (
          <Field key={t.key} label={t.label} htmlFor={t.key}>
            <Input id={t.key} value={terms[t.key]} onChange={(e) => setTerms({ ...terms, [t.key]: e.target.value })} />
          </Field>
        ))}
      </Card>
      <div className="flex justify-end lg:col-span-2">
        <Button onClick={save} disabled={pending}>
          Save
        </Button>
      </div>
    </fieldset>
  );
}
