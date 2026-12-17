import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { WorkspaceChannelConfig } from "@/lib/channels/types";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Database, Json } from "@/types/database";
import type { AgentSnap, ContactSnap, ThreadSnap, WorkspaceSnap } from "./checks";
import type { Channel, WorkingHours } from "./types";

/**
 * Service-role data access for the runtime (guardrail, channels, agents, webhooks). Every query is
 * scoped by a workspace id that came from a trusted source (session, provider signature, or a row we
 * loaded ourselves): spec 7.4.
 */
export type Admin = SupabaseClient<Database>;

let cached: Admin | null = null;
export function db(): Admin {
  cached ??= createAdminClient();
  return cached;
}

/** For tests: point the runtime at a specific client. */
export function setDb(client: Admin | null) {
  cached = client;
}

export interface FullWorkspace extends WorkspaceSnap {
  slug: string;
  custom_domain?: string | null;
  currency: string;
  locale: string;
  terminology: Record<string, string>;
  qualification_questions: { key: string; label: string; type?: string; options?: string[] }[];
  divisions: { key: string; label: string }[];
  service_area: Record<string, unknown>;
  trade_preset: string;
  integrations: Record<string, unknown>;
}

export async function loadWorkspace(workspaceId: string): Promise<FullWorkspace | null> {
  const { data } = await db()
    .from("workspaces")
    .select(
      "id, slug, custom_domain, name, timezone, currency, locale, supervisor_mode, suspended_at, owner_display_name, quiet_hours, settings, terminology, qualification_questions, divisions, service_area, trade_preset, integrations",
    )
    .eq("id", workspaceId)
    .maybeSingle();
  if (!data) return null;
  return {
    ...data,
    quiet_hours: data.quiet_hours as FullWorkspace["quiet_hours"],
    settings: (data.settings ?? {}) as FullWorkspace["settings"],
    terminology: (data.terminology ?? {}) as Record<string, string>,
    qualification_questions: (data.qualification_questions ?? []) as FullWorkspace["qualification_questions"],
    divisions: (data.divisions ?? []) as FullWorkspace["divisions"],
    service_area: (data.service_area ?? {}) as Record<string, unknown>,
    integrations: (data.integrations ?? {}) as Record<string, unknown>,
  };
}

export function channelConfig(ws: FullWorkspace): WorkspaceChannelConfig {
  const twilio = (ws.integrations.twilio ?? {}) as WorkspaceChannelConfig["twilio"];
  const email = (ws.settings.email ?? {}) as WorkspaceChannelConfig["email"];
  return {
    workspaceId: ws.id,
    twilio: { phone_number: twilio?.phone_number, whatsapp_sender: twilio?.whatsapp_sender, messaging_service_sid: twilio?.messaging_service_sid },
    email: { from_name: email?.from_name ?? ws.name, from_address: email?.from_address, reply_to: email?.reply_to },
  };
}

const AGENT_COLS = "id, key, name, enabled, paused_at, max_unanswered_messages, working_hours, breaker_warned_at" as const;

export async function loadAgent(workspaceId: string, agentId: string): Promise<AgentSnap | null> {
  const { data } = await db().from("agents").select(AGENT_COLS).eq("workspace_id", workspaceId).eq("id", agentId).maybeSingle();
  return data ? { ...data, working_hours: data.working_hours as unknown as WorkingHours } : null;
}

export async function loadAgentByKey(workspaceId: string, key: string) {
  const { data } = await db()
    .from("agents")
    .select("*")
    .eq("workspace_id", workspaceId)
    .eq("key", key as Database["public"]["Enums"]["agent_key"])
    .order("position")
    .limit(1)
    .maybeSingle();
  return data;
}

const THREAD_COLS = "id, contact_id, channel, ai_enabled, unanswered_outbound_count" as const;

export async function loadThread(workspaceId: string, threadId: string): Promise<ThreadSnap | null> {
  const { data } = await db().from("threads").select(THREAD_COLS).eq("workspace_id", workspaceId).eq("id", threadId).maybeSingle();
  return data;
}

export async function findThread(workspaceId: string, contactId: string, channel: string): Promise<ThreadSnap | null> {
  const { data } = await db()
    .from("threads")
    .select(THREAD_COLS)
    .eq("workspace_id", workspaceId)
    .eq("contact_id", contactId)
    .eq("channel", channel as Channel)
    .order("last_message_at", { ascending: false, nullsFirst: false })
    .limit(1)
    .maybeSingle();
  return data;
}

export async function loadContact(workspaceId: string, contactId: string): Promise<ContactSnap | null> {
  const { data } = await db()
    .from("contacts")
    .select("id, full_name, phone, email, do_not_contact, sms_consent, sms_opted_out_at, email_opted_out_at, last_inbound_at")
    .eq("workspace_id", workspaceId)
    .eq("id", contactId)
    .maybeSingle();
  return data;
}

/** Thread for a contact on a channel, created if missing. */
export async function ensureThread(
  workspaceId: string,
  contactId: string,
  channel: Channel,
  extra: { enquiryId?: string | null; statusLabel?: string; agentId?: string | null } = {},
): Promise<string> {
  const existing = await findThread(workspaceId, contactId, channel);
  if (existing) return existing.id;
  const { data, error } = await db()
    .from("threads")
    .insert({
      workspace_id: workspaceId,
      contact_id: contactId,
      channel,
      enquiry_id: extra.enquiryId ?? null,
      status_label: extra.statusLabel ?? "New lead",
      assigned_agent_id: extra.agentId ?? null,
      last_message_at: new Date().toISOString(),
    })
    .select("id")
    .single();
  if (error) throw new Error(`Could not create thread: ${error.message}`);
  return data.id;
}

// Logging -------------------------------------------------------------------------------------------

export async function logActivity(row: {
  workspaceId: string;
  actorType: "user" | "agent" | "supervisor" | "system" | "contact";
  agentId?: string | null;
  userId?: string | null;
  action: string;
  summary: string;
  entityType?: string;
  entityId?: string | null;
  metadata?: Record<string, unknown>;
}) {
  await db()
    .from("activity_logs")
    .insert({
      workspace_id: row.workspaceId,
      actor_type: row.actorType,
      actor_agent_id: row.agentId ?? null,
      actor_user_id: row.userId ?? null,
      action: row.action,
      summary: row.summary.slice(0, 500),
      entity_type: row.entityType ?? null,
      entity_id: row.entityId ?? null,
      metadata: (row.metadata ?? {}) as NonNullable<Json>,
    });
}

export async function logDecision(row: {
  workspaceId: string;
  agentId?: string | null;
  kind: string;
  title: string;
  detail?: string | null;
  entityType?: string;
  entityId?: string | null;
}) {
  await db()
    .from("supervisor_decisions")
    .insert({
      workspace_id: row.workspaceId,
      agent_id: row.agentId ?? null,
      kind: row.kind,
      title: row.title.slice(0, 200),
      detail: row.detail?.slice(0, 500) ?? null,
      entity_type: row.entityType ?? null,
      entity_id: row.entityId ?? null,
    });
}

export async function notify(workspaceId: string, title: string, body?: string, link?: string) {
  await db()
    .from("notifications")
    .insert({ workspace_id: workspaceId, title: title.slice(0, 200), body: body?.slice(0, 500) ?? null, link: link ?? null });
}

export async function agentName(workspaceId: string, agentId: string | null | undefined): Promise<string> {
  if (!agentId) return "Automation";
  const { data } = await db().from("agents").select("name").eq("workspace_id", workspaceId).eq("id", agentId).maybeSingle();
  return data?.name ?? "An agent";
}

export async function contactName(workspaceId: string, contactId: string | null | undefined): Promise<string> {
  if (!contactId) return "a contact";
  const { data } = await db().from("contacts").select("full_name, phone, email").eq("workspace_id", workspaceId).eq("id", contactId).maybeSingle();
  return data?.full_name || data?.phone || data?.email || "a contact";
}

export function preview(body: string, n = 120) {
  const s = body.replace(/\s+/g, " ").trim();
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}
