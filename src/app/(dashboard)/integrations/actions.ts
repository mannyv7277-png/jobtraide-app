"use server";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { normalizePhone } from "@/lib/channels/phone";
import { createClient } from "@/lib/supabase/server";
import { canManage, requireWorkspace } from "@/lib/tenant/server";

export type IntegrationState = { error?: string; ok?: boolean } | undefined;

async function requireManager() {
  const s = await requireWorkspace();
  if (!canManage(s.role)) throw new Error("Only owners and admins can change integrations.");
  return s;
}

const phone = z
  .string()
  .trim()
  .optional()
  .transform((v, ctx) => {
    if (!v) return null;
    const n = normalizePhone(v);
    if (!n) ctx.addIssue({ code: "custom", message: `"${v}" isn't a valid phone number` });
    return n;
  });

const TwilioSchema = z.object({
  phone_number: phone,
  whatsapp_sender: phone,
  forward_to: phone,
  messaging_service_sid: z
    .string()
    .trim()
    .regex(/^(MG[0-9a-fA-F]{32})?$/, "Messaging service SID starts with MG")
    .optional(),
});

/** Per-workspace Twilio numbers (no secrets: account credentials are platform env vars). */
export async function updateTwilio(_: IntegrationState, form: FormData): Promise<IntegrationState> {
  const { workspace } = await requireManager();
  const parsed = TwilioSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const supabase = await createClient();
  const { data: ws } = await supabase.from("workspaces").select("integrations").eq("id", workspace.id).single();
  const integrations = (ws?.integrations ?? {}) as Record<string, unknown>;
  const d = parsed.data;
  const twilio = {
    ...((integrations.twilio as object) ?? {}),
    phone_number: d.phone_number,
    whatsapp_sender: d.whatsapp_sender,
    forward_to: d.forward_to,
    messaging_service_sid: d.messaging_service_sid || null,
  };
  const { error } = await supabase
    .from("workspaces")
    .update({ integrations: { ...integrations, twilio } as never })
    .eq("id", workspace.id);
  if (error) return { error: error.code === "23505" ? "That number is already used by another workspace." : "Couldn't save." };
  revalidatePath("/integrations");
  return { ok: true };
}

const EmailSchema = z.object({
  from_name: z.string().trim().max(80).optional(),
  from_address: z.email("From address must be an email").optional().or(z.literal("")),
  reply_to: z.email("Reply-to must be an email").optional().or(z.literal("")),
});

export async function updateEmail(_: IntegrationState, form: FormData): Promise<IntegrationState> {
  const { workspace } = await requireManager();
  const parsed = EmailSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const supabase = await createClient();
  const { data: ws } = await supabase.from("workspaces").select("settings").eq("id", workspace.id).single();
  const settings = (ws?.settings ?? {}) as Record<string, unknown>;
  const d = parsed.data;
  const email = { ...((settings.email as object) ?? {}), from_name: d.from_name || null, from_address: d.from_address || null, reply_to: d.reply_to || null };
  const { error } = await supabase
    .from("workspaces")
    .update({ settings: { ...settings, email } as never })
    .eq("id", workspace.id);
  if (error) return { error: "Couldn't save." };
  revalidatePath("/integrations");
  return { ok: true };
}

/** Issue a new website lead key; the old one stops working immediately. */
export async function rotateLeadKey(): Promise<IntegrationState> {
  const { workspace } = await requireManager();
  const supabase = await createClient();
  const { data: ws } = await supabase.from("workspaces").select("settings").eq("id", workspace.id).single();
  const settings = (ws?.settings ?? {}) as Record<string, unknown>;
  const { error } = await supabase
    .from("workspaces")
    .update({ settings: { ...settings, website_lead_key: `wl_${randomUUID().replaceAll("-", "")}` } as never })
    .eq("id", workspace.id);
  if (error) return { error: "Couldn't rotate the key." };
  revalidatePath("/integrations");
  return { ok: true };
}

/** Unlink Google Calendar: drops the stored (encrypted) refresh token. */
export async function disconnectGoogleCalendar(): Promise<IntegrationState> {
  const { workspace } = await requireManager();
  const supabase = await createClient();
  const { data: ws } = await supabase.from("workspaces").select("integrations").eq("id", workspace.id).single();
  const integrations = { ...((ws?.integrations ?? {}) as Record<string, unknown>) };
  delete integrations.google_calendar;
  const { error } = await supabase
    .from("workspaces")
    .update({ integrations: integrations as never })
    .eq("id", workspace.id);
  if (error) return { error: "Couldn't disconnect." };
  revalidatePath("/integrations");
  return { ok: true };
}

const coord = (min: number, max: number) =>
  z
    .string()
    .trim()
    .optional()
    .transform((v, ctx) => {
      if (!v) return null;
      const n = Number(v);
      if (!Number.isFinite(n) || n < min || n > max) ctx.addIssue({ code: "custom", message: `Must be between ${min} and ${max}` });
      return n;
    });

const WeatherSchema = z.object({ lat: coord(-90, 90), lon: coord(-180, 180), location_label: z.string().trim().max(80).optional() });

/** Weather check location (spec 15.5). Rules come from the trade preset and live in workspaces.weather. */
export async function updateWeatherLocation(_: IntegrationState, form: FormData): Promise<IntegrationState> {
  const { workspace } = await requireManager();
  const parsed = WeatherSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const supabase = await createClient();
  const { data: ws } = await supabase.from("workspaces").select("weather").eq("id", workspace.id).single();
  const weather = { ...((ws?.weather ?? {}) as Record<string, unknown>), ...parsed.data, location_label: parsed.data.location_label || null };
  const { error } = await supabase
    .from("workspaces")
    .update({ weather: weather as never })
    .eq("id", workspace.id);
  if (error) return { error: "Couldn't save." };
  revalidatePath("/integrations");
  return { ok: true };
}

const MetaSchema = z.object({
  page_id: z
    .string()
    .trim()
    .regex(/^\d{0,30}$/, "Page ID is a number"),
});

/** Links a Facebook page so its lead-ad webhooks land in this workspace. */
export async function updateMetaPage(_: IntegrationState, form: FormData): Promise<IntegrationState> {
  const { workspace } = await requireManager();
  const parsed = MetaSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const supabase = await createClient();
  const { data: ws } = await supabase.from("workspaces").select("integrations").eq("id", workspace.id).single();
  const integrations = (ws?.integrations ?? {}) as Record<string, unknown>;
  const meta = { ...((integrations.meta as object) ?? {}), page_id: parsed.data.page_id || null };
  const { error } = await supabase
    .from("workspaces")
    .update({ integrations: { ...integrations, meta } as never })
    .eq("id", workspace.id);
  if (error) return { error: "Couldn't save." };
  revalidatePath("/integrations");
  return { ok: true };
}

/** Issue a new Google lead form key (paste it into the form's webhook "Key" field). */
export async function rotateGoogleLeadsKey(): Promise<IntegrationState> {
  const { workspace } = await requireManager();
  const supabase = await createClient();
  const { data: ws } = await supabase.from("workspaces").select("settings").eq("id", workspace.id).single();
  const settings = (ws?.settings ?? {}) as Record<string, unknown>;
  const { error } = await supabase
    .from("workspaces")
    .update({ settings: { ...settings, google_leads_key: `gl_${randomUUID().replaceAll("-", "")}` } as never })
    .eq("id", workspace.id);
  if (error) return { error: "Couldn't rotate the key." };
  revalidatePath("/integrations");
  return { ok: true };
}

const StripeSchema = z.object({
  account_id: z
    .string()
    .trim()
    .regex(/^(acct_[A-Za-z0-9]{6,})?$/, "Stripe account IDs start with acct_")
    .optional(),
});

/** Advanced: paste an account already connected to the platform (Connect with Stripe is the normal way). */
export async function updateStripeAccount(_: IntegrationState, form: FormData): Promise<IntegrationState> {
  const { workspace } = await requireManager();
  const parsed = StripeSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const supabase = await createClient();
  const { data: ws } = await supabase.from("workspaces").select("integrations").eq("id", workspace.id).single();
  const integrations = (ws?.integrations ?? {}) as Record<string, unknown>;
  // A pasted id replaces any earlier connection; its status is checked again before the next payment.
  const stripe = { account_id: parsed.data.account_id || null, demo: false, card_payments_status: null, status_checked_at: null };
  const { error } = await supabase
    .from("workspaces")
    .update({ integrations: { ...integrations, stripe } as never })
    .eq("id", workspace.id);
  if (error) return { error: "Couldn't save." };
  revalidatePath("/integrations");
  return { ok: true };
}

/** Mock mode only: mark QuickBooks connected so the sync can be demoed. */
export async function connectQuickBooksDemoAction(): Promise<IntegrationState> {
  const { workspace } = await requireManager();
  const { integrationsMode } = await import("@/lib/channels");
  if (integrationsMode() === "live") return { error: "Use Connect QuickBooks in live mode." };
  const { connectQuickBooksDemo } = await import("@/lib/integrations/quickbooks");
  await connectQuickBooksDemo(workspace.id);
  revalidatePath("/integrations");
  return { ok: true };
}

export async function disconnectQuickBooksAction(): Promise<IntegrationState> {
  const { workspace } = await requireManager();
  const { disconnectQuickBooks } = await import("@/lib/integrations/quickbooks");
  await disconnectQuickBooks(workspace.id);
  revalidatePath("/integrations");
  return { ok: true };
}

export async function syncQuickBooksAction(): Promise<IntegrationState & { invoices?: number; payments?: number }> {
  const { workspace } = await requireManager();
  const { syncAllToQuickBooks } = await import("@/lib/integrations/quickbooks");
  const r = await syncAllToQuickBooks(workspace.id);
  revalidatePath("/integrations");
  return r.error ? { error: r.error } : { ok: true, invoices: r.invoices, payments: r.payments };
}

/** Mock mode only: mark Stripe connected with a demo account so the flow can be shown. */
export async function connectStripeDemoAction(): Promise<IntegrationState> {
  const { workspace } = await requireManager();
  const { integrationsMode } = await import("@/lib/channels");
  if (integrationsMode() === "live") return { error: "Use Connect with Stripe in live mode." };
  const { connectStripeDemo } = await import("@/lib/integrations/stripe-connect");
  await connectStripeDemo(workspace.id);
  revalidatePath("/integrations");
  return { ok: true };
}

/** Unlink the Stripe account in this app (the account itself stays open at Stripe). */
export async function disconnectStripeAction(): Promise<IntegrationState> {
  const { workspace } = await requireManager();
  const { disconnectStripe } = await import("@/lib/integrations/stripe-connect");
  await disconnectStripe(workspace.id);
  revalidatePath("/integrations");
  return { ok: true };
}

/** Other ways to pay: instructions and an optional outside payment link shown on every invoice. */
export async function updatePaymentOptions(_: IntegrationState, form: FormData): Promise<IntegrationState> {
  const { workspace } = await requireManager();
  const { PaymentOptionsSchema } = await import("@/lib/payment-options");
  const parsed = PaymentOptionsSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const supabase = await createClient();
  const { data: ws } = await supabase.from("workspaces").select("settings").eq("id", workspace.id).single();
  const settings = (ws?.settings ?? {}) as Record<string, unknown>;
  const { error } = await supabase
    .from("workspaces")
    .update({ settings: { ...settings, payment_options: parsed.data } as never })
    .eq("id", workspace.id);
  if (error) return { error: "Couldn't save." };
  revalidatePath("/integrations");
  return { ok: true };
}
