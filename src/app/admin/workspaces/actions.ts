"use server";
import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { z } from "zod";
import { NewWorkspaceSchema, type NewWorkspaceInput } from "@/lib/admin/new-workspace";
import { buildProvisioningCatalog } from "@/lib/provisioning";
import { createAdminClient } from "@/lib/supabase/admin";
import { ACTIVE_WORKSPACE_COOKIE, getSession } from "@/lib/tenant/server";

export type CreateWorkspaceResult = { error?: string; workspaceId?: string; inviteUrl?: string };

/** Wizard step 8: create + provision a workspace and invite its owner. Platform admin only. */
export async function createWorkspace(input: NewWorkspaceInput): Promise<CreateWorkspaceResult> {
  const session = await getSession();
  if (!session?.profile.is_platform_admin) return { error: "Platform admin only." };
  const parsed = NewWorkspaceSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form." };
  const d = parsed.data;
  const admin = createAdminClient();

  const { data: exists } = await admin.from("workspaces").select("id").eq("slug", d.slug).maybeSingle();
  if (exists) return { error: "That slug is taken." };

  const ownerFirst = d.owner_name.split(" ")[0]!;
  const { data: ws, error } = await admin
    .from("workspaces")
    .insert({
      slug: d.slug,
      name: d.name,
      trade_preset: d.trade_preset,
      currency: d.currency,
      timezone: d.timezone,
      service_area: { center_zip: d.center_zip || null, radius_miles: d.radius_miles, zip_allowlist: [], states: [] },
      owner_display_name: ownerFirst,
      seat_limit: d.seat_limit,
      supervisor_mode: "ask_before_sending", // safe default for new tenants (spec 2.4)
      branding: {
        app_name: d.name,
        app_subtitle: d.branding.app_subtitle,
        logo_mark_url: d.branding.logo_mark_url || null,
        show_powered_by: true,
        colors: {
          sidebar_from: d.branding.sidebar_from,
          sidebar_via: d.branding.sidebar_via,
          sidebar_to: d.branding.sidebar_to,
          primary: d.branding.primary,
          accent: d.branding.accent,
          ai_badge: d.branding.accent,
          chart_4: d.branding.primary,
        },
      },
    })
    .select("id")
    .single();
  if (error || !ws) return { error: "Couldn't create the workspace." };

  const catalog = buildProvisioningCatalog(d.trade_preset, {
    ownerDisplayName: ownerFirst,
    enabledAgents: d.enabled_agents,
    tone: d.tone as never,
    enabledAutomations: d.enabled_automations,
  });
  catalog.divisions = d.divisions.map((x) => ({
    ...x,
    key:
      x.key ||
      x.label
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_|_$/g, ""),
  }));
  catalog.terminology = d.terminology;
  const { error: provErr } = await admin.rpc("provision_workspace", { p_workspace_id: ws.id, p_catalog: catalog as never });
  if (provErr) {
    await admin.from("workspaces").delete().eq("id", ws.id);
    return { error: `Provisioning failed: ${provErr.message}` };
  }

  const token = randomBytes(24).toString("base64url");
  await admin.from("workspace_invites").insert({
    workspace_id: ws.id,
    email: d.owner_email.toLowerCase(),
    role: "owner",
    token,
    expires_at: new Date(Date.now() + 14 * 86_400_000).toISOString(),
  });
  await admin.from("activity_logs").insert({
    workspace_id: ws.id,
    actor_type: "user",
    actor_user_id: session.user.id,
    action: "workspace.created",
    summary: `Workspace created by platform admin`,
  });

  revalidatePath("/admin/workspaces");
  return { workspaceId: ws.id, inviteUrl: `/invite/${token}` };
}

/** Open a workspace as platform admin (read access via RLS is_platform_admin). */
export async function openWorkspace(workspaceId: string) {
  const session = await getSession();
  if (!session?.profile.is_platform_admin) throw new Error("Platform admin only");
  (await cookies()).set(ACTIVE_WORKSPACE_COOKIE, z.uuid().parse(workspaceId), {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  });
}
