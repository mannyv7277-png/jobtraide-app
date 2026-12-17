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
