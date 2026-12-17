import "server-only";
import { normalizePhone } from "@/lib/channels/phone";
import { db, loadAgentByKey } from "@/lib/supervisor/store";
import type { Channel } from "@/lib/supervisor/types";

export interface ContactInput {
  workspaceId: string;
  phone?: string | null;
  email?: string | null;
  fullName?: string | null;
  source: string;
  channel: Channel;
  zip?: string | null;
  smsConsent?: boolean;
  type?: "lead" | "supplier";
}

/** Find a contact by phone, then email; create a lead if none. */
export async function findOrCreateContact(input: ContactInput): Promise<{ id: string; fullName: string | null; created: boolean }> {
  const phone = normalizePhone(input.phone);
  const email = input.email?.trim().toLowerCase() || null;
  const now = new Date().toISOString();

  let found: { id: string; full_name: string | null } | null = null;
  if (phone) {
    const { data } = await db()
      .from("contacts")
      .select("id, full_name")
      .eq("workspace_id", input.workspaceId)
      .eq("phone", phone)
      .order("created_at")
      .limit(1)
      .maybeSingle();
    found = data;
  }
  if (!found && email) {
    const { data } = await db()
      .from("contacts")
      .select("id, full_name")
      .eq("workspace_id", input.workspaceId)
      .ilike("email", email)
      .order("created_at")
      .limit(1)
      .maybeSingle();
    found = data;
  }
  if (found) {
    const patch: { last_inbound_at: string; last_activity_at: string; full_name?: string; sms_consent?: boolean } = {
      last_inbound_at: now,
      last_activity_at: now,
    };
    if (!found.full_name && input.fullName) patch.full_name = input.fullName;
    if (input.smsConsent) patch.sms_consent = true;
    await db().from("contacts").update(patch).eq("id", found.id);
    return { id: found.id, fullName: found.full_name ?? input.fullName ?? null, created: false };
  }

  const { data, error } = await db()
    .from("contacts")
    .insert({
      workspace_id: input.workspaceId,
      type: input.type ?? "lead",
      full_name: input.fullName?.trim() || null,
      phone,
      email,
      zip: input.zip ?? null,
      source: input.source,
      preferred_channel: input.channel === "web" ? (phone ? "sms" : "email") : input.channel,
      sms_consent: input.smsConsent ?? false,
      last_inbound_at: now,
      last_activity_at: now,
    })
    .select("id, full_name")
    .single();
  if (error) throw new Error(`Could not create contact: ${error.message}`);
  return { id: data.id, fullName: data.full_name, created: true };
}

/** The contact's open enquiry, or a new one at the first stage, assigned to the Lead Responder. */
export async function ensureOpenEnquiry(workspaceId: string, contactId: string, summary: string): Promise<{ id: string; created: boolean }> {
  const { data: open } = await db()
    .from("enquiries")
    .select("id")
    .eq("workspace_id", workspaceId)
    .eq("contact_id", contactId)
    .is("won_at", null)
    .is("lost_at", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (open) return { id: open.id, created: false };
  const [{ data: stage }, lead] = await Promise.all([
    db().from("pipeline_stages").select("id").eq("workspace_id", workspaceId).order("position").limit(1).maybeSingle(),
    loadAgentByKey(workspaceId, "lead_responder"),
  ]);
  const { data, error } = await db()
    .from("enquiries")
    .insert({ workspace_id: workspaceId, contact_id: contactId, stage_id: stage?.id ?? null, summary, assigned_agent_id: lead?.id ?? null })
    .select("id")
    .single();
  if (error) throw new Error(`Could not create enquiry: ${error.message}`);
  return { id: data.id, created: true };
}
