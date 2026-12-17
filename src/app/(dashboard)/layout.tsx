import { AppShell } from "@/components/shell/app-shell";
import { createClient } from "@/lib/supabase/server";
import { resolveBranding } from "@/lib/tenant/branding";
import { requireWorkspace } from "@/lib/tenant/server";
import { term } from "@/lib/tenant/terminology";
import type { SidebarCountKey } from "@/config/nav";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const session = await requireWorkspace();
  const ws = session.workspace;
  const supabase = await createClient();
  const [{ data: counts }, { data: seats }, { data: notifications }] = await Promise.all([
    supabase.rpc("get_sidebar_counts", { p_workspace_id: ws.id }),
    supabase.from("v_seat_usage").select("seats_used, seat_limit, plan_name").eq("workspace_id", ws.id).maybeSingle(),
    supabase
      .from("notifications")
      .select("id, title, body, link, read_at, created_at")
      .eq("workspace_id", ws.id)
      .or(`user_id.is.null,user_id.eq.${session.user.id}`)
      .order("created_at", { ascending: false })
      .limit(10),
  ]);
  const member = session.memberships.find((m) => m.workspace_id === ws.id);
  const displayName = member?.display_name || session.profile.full_name || session.user.email || "You";

  return (
    <AppShell
      branding={resolveBranding({ app_name: ws.name, ...ws.branding })}
      fieldTeamLabel={term(ws.terminology, "field_team")}
      counts={(counts ?? {}) as Partial<Record<SidebarCountKey | "approvals_pending", number>>}
      supervisorMode={ws.supervisor_mode}
      seats={{ used: seats?.seats_used ?? 0, limit: seats?.seat_limit ?? ws.seat_limit, plan: seats?.plan_name ?? ws.plan_name }}
      user={{ name: displayName, role: member?.title || session.role || "Member", avatarUrl: session.profile.avatar_url }}
      workspaces={session.memberships.map((m) => ({ id: m.workspace_id, name: m.workspace.name }))}
      activeWorkspaceId={ws.id}
      isPlatformAdmin={session.profile.is_platform_admin}
      notifications={notifications ?? []}
    >
      {children}
    </AppShell>
  );
}
