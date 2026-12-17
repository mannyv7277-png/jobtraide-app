import "server-only";
import { normalizePhone } from "@/lib/channels/phone";
import { db } from "@/lib/supervisor/store";

/** Webhooks resolve the workspace by the number that was called or texted (spec 15.2). */
export async function workspaceIdByNumber(to: string | null | undefined, kind: "phone" | "whatsapp" = "phone"): Promise<string | null> {
  const num = normalizePhone(to);
  if (!num) return null;
  const path = kind === "whatsapp" ? "integrations->twilio->>whatsapp_sender" : "integrations->twilio->>phone_number";
  const { data } = await db().from("workspaces").select("id").eq(path, num).is("suspended_at", null).limit(1).maybeSingle();
  if (data) return data.id;
  if (kind === "whatsapp") return workspaceIdByNumber(num, "phone");
  return null;
}

/** Website form leads carry a per-workspace public key (x-lead-key). */
export async function workspaceIdByLeadKey(key: string | null | undefined): Promise<string | null> {
  if (!key || key.length < 10) return null;
  const { data } = await db().from("workspaces").select("id").eq("settings->>website_lead_key", key).is("suspended_at", null).maybeSingle();
  return data?.id ?? null;
}

/** Google lead form webhooks carry the workspace's google_key in the body. */
export async function workspaceIdByGoogleKey(key: string | null | undefined): Promise<string | null> {
  if (!key || key.length < 10) return null;
  const { data } = await db().from("workspaces").select("id").eq("settings->>google_leads_key", key).is("suspended_at", null).maybeSingle();
  return data?.id ?? null;
}

/** Meta leadgen webhooks name the Facebook page; each workspace links one page id. */
export async function workspaceIdByMetaPage(pageId: string | null | undefined): Promise<string | null> {
  if (!pageId) return null;
  const { data } = await db().from("workspaces").select("id").eq("integrations->meta->>page_id", pageId).is("suspended_at", null).limit(1).maybeSingle();
  return data?.id ?? null;
}

/** Inbound email: suppliers+{slug}@… (Postmark puts the +tag in MailboxHash). */
export async function workspaceIdByInboundHash(hash: string | null | undefined): Promise<string | null> {
  const slug = hash?.trim().toLowerCase();
  if (!slug) return null;
  const { data } = await db().from("workspaces").select("id").eq("slug", slug).is("suspended_at", null).maybeSingle();
  return data?.id ?? null;
}
