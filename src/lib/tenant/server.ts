import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { DEFAULT_BRANDING } from "./branding";
import { decodeHint } from "./resolve";
import type { Branding, MemberRole, WorkspaceContext } from "./types";

export const ACTIVE_WORKSPACE_COOKIE = "active_workspace_id";

const WORKSPACE_COLUMNS =
  "id, slug, custom_domain, name, branding, trade_preset, divisions, terminology, qualification_questions, currency, locale, timezone, supervisor_mode, owner_display_name, plan_name, seat_limit" as const;

export interface Membership {
  workspace_id: string;
  role: MemberRole;
  title: string | null;
  display_name: string | null;
  workspace: { id: string; name: string; slug: string; branding: Branding };
}

export interface SessionContext {
  user: { id: string; email: string | null };
  profile: { full_name: string | null; avatar_url: string | null; is_platform_admin: boolean };
  memberships: Membership[];
  workspace: WorkspaceContext | null;
  role: MemberRole | null;
}

/** Current user + active workspace, validated against membership (RLS) on every request. */
export const getSession = cache(async (): Promise<SessionContext | null> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const [{ data: profile }, { data: memberRows }] = await Promise.all([
    supabase.from("profiles").select("full_name, avatar_url, is_platform_admin").eq("id", user.id).maybeSingle(),
    supabase.from("workspace_members").select("workspace_id, role, title, display_name, workspaces(id, name, slug, branding)").eq("user_id", user.id),
  ]);

  const memberships: Membership[] = (memberRows ?? [])
    .filter((m) => m.workspaces)
    .map((m) => ({
      workspace_id: m.workspace_id,
      role: m.role as MemberRole,
      title: m.title,
      display_name: m.display_name,
      workspace: m.workspaces as unknown as Membership["workspace"],
    }))
    .sort((a, b) => a.workspace.name.localeCompare(b.workspace.name));

  const cookieStore = await cookies();
  const wanted = cookieStore.get(ACTIVE_WORKSPACE_COOKIE)?.value;
  const isAdmin = !!profile?.is_platform_admin;

  // Prefer the cookie if it's a workspace the user belongs to (or any workspace for platform admins).
  let activeId = memberships.find((m) => m.workspace_id === wanted)?.workspace_id ?? null;
  if (!activeId && wanted && isAdmin) activeId = wanted;
  if (!activeId) {
    // Custom domain / subdomain hint picks the tenant when the user is a member there.
    const hint = decodeHint((await headers()).get("x-workspace-hint"));
    if (hint.kind === "subdomain") activeId = memberships.find((m) => m.workspace.slug === hint.slug)?.workspace_id ?? null;
    activeId ??= memberships[0]?.workspace_id ?? null;
  }

  let workspace: WorkspaceContext | null = null;
  if (activeId) {
    const { data } = await supabase.from("workspaces").select(WORKSPACE_COLUMNS).eq("id", activeId).maybeSingle();
    workspace = (data as unknown as WorkspaceContext) ?? null;
  }

  return {
    user: { id: user.id, email: user.email ?? null },
    profile: {
      full_name: profile?.full_name ?? null,
      avatar_url: profile?.avatar_url ?? null,
      is_platform_admin: isAdmin,
    },
    memberships,
    workspace,
    role: memberships.find((m) => m.workspace_id === workspace?.id)?.role ?? (isAdmin && workspace ? "admin" : null),
  };
});

/** For dashboard pages: requires a signed-in user with an active workspace. */
export async function requireWorkspace() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!session.workspace) {
    if (session.profile.is_platform_admin) redirect("/admin/workspaces");
    redirect("/login?error=no_workspace");
  }
  return session as SessionContext & { workspace: WorkspaceContext; role: MemberRole };
}

export function canManage(role: MemberRole | null) {
  return role === "owner" || role === "admin";
}

export function canEditMoney(role: MemberRole | null) {
  return role === "owner" || role === "admin" || role === "office";
}

/**
 * Branding for the current request: the active workspace when signed in, otherwise the
 * Host hint (custom domain / subdomain) for public pages, otherwise platform defaults.
 */
export const getRequestBranding = cache(async (): Promise<{ branding: Branding; workspaceName: string | null }> => {
  const session = await getSession().catch(() => null);
  if (session?.workspace) return { branding: session.workspace.branding, workspaceName: session.workspace.name };

  const hint = decodeHint((await headers()).get("x-workspace-hint"));
  if (hint.kind !== "none" && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    // Public branding lookup only (name + branding), never tenant data.
    const admin = createAdminClient();
    const q = admin.from("workspaces").select("name, branding").is("suspended_at", null);
    const { data } = hint.kind === "subdomain" ? await q.eq("slug", hint.slug).maybeSingle() : await q.eq("custom_domain", hint.host).maybeSingle();
    if (data) return { branding: { app_name: data.name, ...(data.branding as Branding) }, workspaceName: data.name };
  }
  return { branding: DEFAULT_BRANDING, workspaceName: null };
});
