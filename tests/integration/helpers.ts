import { createClient } from "@supabase/supabase-js";
import { buildProvisioningCatalog } from "@/lib/provisioning";
import type { Database } from "@/types/database";

/** Integration suites run against a Supabase stack (local `supabase start`, or CI). Skipped otherwise. */
export const hasSupabase = !!(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);

export function admin() {
  return createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

let n = 0;
/** A throwaway provisioned workspace (agents, rules, stages) for one test file. */
export async function createTestWorkspace(opts: { mode?: "autopilot" | "ask_before_sending" | "paused"; timezone?: string } = {}) {
  const db = admin();
  const slug = `it-${Date.now().toString(36)}-${n++}`;
  const { data: ws, error } = await db
    .from("workspaces")
    .insert({
      slug,
      name: "Integration Test Co",
      trade_preset: "general_contracting",
      timezone: opts.timezone ?? "America/Los_Angeles",
      supervisor_mode: opts.mode ?? "autopilot",
      owner_display_name: "Taylor",
      service_area: { center_zip: "94110", radius_miles: 30 },
      integrations: { twilio: { phone_number: `+1555${String(Date.now()).slice(-7)}` } },
    })
    .select("id, integrations, settings")
    .single();
  if (error) throw error;
  const catalog = buildProvisioningCatalog("general_contracting", { ownerDisplayName: "Taylor" });
  const { error: pErr } = await db.rpc("provision_workspace", { p_workspace_id: ws.id, p_catalog: catalog as never });
  if (pErr) throw pErr;
  // Daytime-independent by default: quiet hours are tested explicitly.
  await db.from("supervisor_rules").update({ enabled: false }).eq("workspace_id", ws.id).eq("key", "quiet_hours");
  const { data: agents } = await db.from("agents").select("id, key").eq("workspace_id", ws.id);
  const agentId = (key: string) => agents!.find((a) => a.key === key)!.id;
  return {
    id: ws.id,
    slug,
    number: (ws.integrations as { twilio: { phone_number: string } }).twilio.phone_number,
    leadKey: (ws.settings as { website_lead_key: string }).website_lead_key,
    agentId,
  };
}

export async function deleteTestWorkspace(id: string) {
  const db = admin();
  for (const t of ["approvals", "payments", "invoices", "quotes", "appointments", "tasks", "messages", "threads", "call_logs", "enquiries"] as const) {
    await db.from(t).delete().eq("workspace_id", id);
  }
  await db.from("workspaces").delete().eq("id", id);
}

export async function setMode(id: string, mode: "autopilot" | "ask_before_sending" | "paused") {
  await admin().from("workspaces").update({ supervisor_mode: mode }).eq("id", id);
}

export async function setRule(id: string, key: string, enabled: boolean, config?: Record<string, unknown>) {
  await admin()
    .from("supervisor_rules")
    .update({ enabled, ...(config ? { config: config as never } : {}) })
    .eq("workspace_id", id)
    .eq("key", key);
}

export async function makeContact(workspaceId: string, extra: Partial<Database["public"]["Tables"]["contacts"]["Insert"]> = {}) {
  const { data, error } = await admin()
    .from("contacts")
    .insert({
      workspace_id: workspaceId,
      full_name: "Casey Test",
      phone: `+1415${String(Math.floor(Math.random() * 1e7)).padStart(7, "0")}`,
      email: `casey${Math.floor(Math.random() * 1e6)}@example.com`,
      last_inbound_at: new Date().toISOString(),
      ...extra,
    })
    .select("id, phone")
    .single();
  if (error) throw error;
  return data;
}
