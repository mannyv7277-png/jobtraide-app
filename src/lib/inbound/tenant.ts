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
