"use server";
import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { canManage, requireWorkspace } from "@/lib/tenant/server";
import type { Branding } from "@/lib/tenant/types";

export type SettingsState = { error?: string; ok?: boolean; inviteUrl?: string } | undefined;

async function requireManager() {
  const s = await requireWorkspace();
  if (!canManage(s.role)) throw new Error("Only owners and admins can change settings.");
  return s;
}

const isTimeZone = (tz: string) => {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

const CompanySchema = z.object({
  name: z.string().trim().min(1).max(120),
  owner_display_name: z.string().trim().max(80).optional(),
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/, "Currency must be a 3-letter code"),
  locale: z
    .string()
    .trim()
    .regex(/^[a-z]{2}(-[A-Z]{2})?$/, "Locale like en-US"),
  timezone: z.string().refine(isTimeZone, "Unknown timezone"),
  center_zip: z
    .string()
    .trim()
    .regex(/^\d{5}$/, "ZIP must be 5 digits")
    .optional()
    .or(z.literal("")),
  radius_miles: z.coerce.number().int().min(1).max(500).optional(),
  quiet_start: z.string().regex(/^\d{2}:\d{2}$/),
  quiet_end: z.string().regex(/^\d{2}:\d{2}$/),
});

export async function updateCompany(_: SettingsState, form: FormData): Promise<SettingsState> {
  const { workspace } = await requireManager();
  const parsed = CompanySchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const d = parsed.data;
  const supabase = await createClient();
  const { data: current } = await supabase.from("workspaces").select("service_area").eq("id", workspace.id).single();
  const { error } = await supabase
    .from("workspaces")
    .update({
      name: d.name,
      owner_display_name: d.owner_display_name || null,
      currency: d.currency,
      locale: d.locale,
      timezone: d.timezone,
      service_area: { ...((current?.service_area as object) ?? {}), center_zip: d.center_zip || null, radius_miles: d.radius_miles ?? null },
      quiet_hours: { start: d.quiet_start, end: d.quiet_end },
    })
    .eq("id", workspace.id);
  if (error) return { error: "Couldn't save." };
  revalidatePath("/", "layout");
  return { ok: true };
}

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Colors must be hex like #1F5FE0");
const BrandingSchema = z.object({
  app_name: z.string().trim().min(1).max(60),
  app_subtitle: z.string().trim().max(60),
  logo_mark_url: z.url().optional().or(z.literal("")),
  logo_url: z.url().optional().or(z.literal("")),
  sidebar_from: hex,
  sidebar_via: hex,
  sidebar_to: hex,
  primary: hex,
  accent: hex,
  radius: z.enum(["8px", "12px", "16px", "20px"]),
  show_powered_by: z.enum(["on"]).optional(),
});

export async function updateBranding(_: SettingsState, form: FormData): Promise<SettingsState> {
  const { workspace } = await requireManager();
  const parsed = BrandingSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const d = parsed.data;
  const prev = workspace.branding ?? {};
  const branding: Branding = {
    ...prev,
    app_name: d.app_name,
    app_subtitle: d.app_subtitle,
    logo_mark_url: d.logo_mark_url || null,
    logo_url: d.logo_url || null,
    radius: d.radius,
    show_powered_by: d.show_powered_by === "on",
    colors: {
      ...(prev.colors ?? {}),
      sidebar_from: d.sidebar_from,
      sidebar_via: d.sidebar_via,
      sidebar_to: d.sidebar_to,
      primary: d.primary,
      accent: d.accent,
      ai_badge: d.accent,
      chart_4: d.primary,
    },
  };
  const supabase = await createClient();
  const { error } = await supabase
    .from("workspaces")
    .update({ branding: branding as never })
    .eq("id", workspace.id);
  if (error) return { error: "Couldn't save branding." };
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Upload a logo to the public `branding/{workspace_id}/` bucket path. */
export async function uploadLogo(_: SettingsState, form: FormData): Promise<SettingsState & { url?: string }> {
  const { workspace } = await requireManager();
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose an image." };
  if (file.size > 1_000_000) return { error: "Logo must be under 1 MB." };
  const ext = { "image/png": "png", "image/svg+xml": "svg", "image/jpeg": "jpg", "image/webp": "webp" }[file.type];
  if (!ext) return { error: "Use PNG, SVG, JPG or WEBP." };
  const supabase = await createClient();
  const path = `${workspace.id}/logo-${Date.now()}.${ext}`;
  const { error } = await supabase.storage.from("branding").upload(path, file, { contentType: file.type, upsert: true });
  if (error) return { error: `Upload failed: ${error.message}` };
  const { data } = supabase.storage.from("branding").getPublicUrl(path);
  return { ok: true, url: data.publicUrl };
}

const DivisionsSchema = z.object({
  divisions: z
    .array(
      z.object({
        key: z.string().regex(/^[a-z0-9_]{1,60}$/),
        label: z.string().trim().min(1).max(60),
        color: z
          .string()
          .regex(/^#[0-9a-fA-F]{6}$/)
          .optional(),
        weather_sensitive: z.boolean().optional(),
      }),
    )
    .min(1)
    .max(30),
  terminology: z.object({
    site_visit: z.string().trim().min(1).max(40),
    job: z.string().trim().min(1).max(40),
    field_team: z.string().trim().min(1).max(40),
    quote: z.string().trim().min(1).max(40),
    customer: z.string().trim().min(1).max(40),
  }),
});

export async function updateDivisions(input: z.input<typeof DivisionsSchema>): Promise<SettingsState> {
  const { workspace } = await requireManager();
  const parsed = DivisionsSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const keys = new Set(parsed.data.divisions.map((d) => d.key));
  if (keys.size !== parsed.data.divisions.length) return { error: "Division names must be unique." };
  const supabase = await createClient();
  const { error } = await supabase.from("workspaces").update({ divisions: parsed.data.divisions, terminology: parsed.data.terminology }).eq("id", workspace.id);
  if (error) return { error: "Couldn't save." };
  revalidatePath("/", "layout");
  return { ok: true };
}

const InviteSchema = z.object({ email: z.email(), role: z.enum(["admin", "office", "field", "viewer"]) });

export async function createInvite(_: SettingsState, form: FormData): Promise<SettingsState> {
  const { workspace } = await requireManager();
  const parsed = InviteSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "Enter a valid email and role." };
  const supabase = await createClient();
  const { count } = await supabase.from("workspace_members").select("id", { count: "exact", head: true }).eq("workspace_id", workspace.id);
  if ((count ?? 0) >= workspace.seat_limit) return { error: `All ${workspace.seat_limit} seats are used.` };
  const token = randomBytes(24).toString("base64url");
  const { error } = await supabase.from("workspace_invites").insert({
    workspace_id: workspace.id,
    email: parsed.data.email.toLowerCase(),
    role: parsed.data.role,
    token,
    expires_at: new Date(Date.now() + 7 * 86_400_000).toISOString(),
  });
  if (error) return { error: "Couldn't create the invite." };
  revalidatePath("/settings/team");
  // Email delivery arrives with the email channel (Phase 2); share the link for now.
  return { ok: true, inviteUrl: `/invite/${token}` };
}

// ---- Domains (Phase 4) ----

export async function saveCustomDomain(_: SettingsState, form: FormData): Promise<SettingsState> {
  const { workspace } = await requireManager();
  const { setPendingCustomDomain } = await import("@/lib/domains");
  const r = await setPendingCustomDomain(workspace.id, String(form.get("domain") ?? ""));
  if (!r.ok) return { error: r.error };
  revalidatePath("/settings/domains");
  return { ok: true };
}

export async function checkCustomDomain(): Promise<SettingsState> {
  const { workspace } = await requireManager();
  const { verifyCustomDomain } = await import("@/lib/domains");
  try {
    const r = await verifyCustomDomain(workspace.id);
    revalidatePath("/settings/domains");
    return r.status === "verified" ? { ok: true } : { error: r.detail ?? "Not verified yet." };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Couldn't check the domain." };
  }
}

export async function removeCustomDomainAction(): Promise<SettingsState> {
  const { workspace } = await requireManager();
  const { removeCustomDomain } = await import("@/lib/domains");
  await removeCustomDomain(workspace.id);
  revalidatePath("/settings/domains");
  return { ok: true };
}

export async function saveEmailDomain(_: SettingsState, form: FormData): Promise<SettingsState> {
  const { workspace } = await requireManager();
  const { addEmailDomain } = await import("@/lib/domains");
  try {
    const r = await addEmailDomain(workspace.id, String(form.get("domain") ?? ""));
    if (!r.ok) return { error: r.error };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Couldn't add the domain." };
  }
  revalidatePath("/settings/domains");
  return { ok: true };
}

export async function checkEmailDomain(): Promise<SettingsState> {
  const { workspace } = await requireManager();
  const { verifyEmailDomain } = await import("@/lib/domains");
  try {
    const r = await verifyEmailDomain(workspace.id);
    revalidatePath("/settings/domains");
    return r.status === "verified" ? { ok: true } : { error: "Not verified yet. DNS changes can take up to a few hours." };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Couldn't check the domain." };
  }
}

export async function removeEmailDomainAction(): Promise<SettingsState> {
  const { workspace } = await requireManager();
  const { removeEmailDomain } = await import("@/lib/domains");
  await removeEmailDomain(workspace.id);
  revalidatePath("/settings/domains");
  return { ok: true };
}
