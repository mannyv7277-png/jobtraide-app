import { DataTable } from "@/components/shared/data-table";
import { InviteForm } from "@/components/settings/invite-form";
import { Badge } from "@/components/ui/badge";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/tenant/format";
import { canManage, requireWorkspace } from "@/lib/tenant/server";

export default async function TeamSettingsPage() {
  const { workspace: ws, role } = await requireWorkspace();
  const supabase = await createClient();
  const [{ data: members }, { data: invites }] = await Promise.all([
    supabase.from("workspace_members").select("id, role, title, display_name, created_at, profiles(full_name)").eq("workspace_id", ws.id).order("created_at"),
    canManage(role)
      ? supabase
          .from("workspace_invites")
          .select("id, email, role, expires_at, created_at")
          .eq("workspace_id", ws.id)
          .is("accepted_at", null)
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [] as { id: string; email: string; role: string; expires_at: string; created_at: string }[] }),
  ]);
  const used = members?.length ?? 0;
  return (
    <div className="space-y-5">
      <Card>
        <CardTitle>
          {ws.plan_name} · {used} of {ws.seat_limit} seats
        </CardTitle>
        <CardDescription className="mt-1">Seats count everyone with a login. Field crew without logins don&apos;t use a seat.</CardDescription>
        {canManage(role) ? <InviteForm /> : null}
      </Card>
      <DataTable
        rows={members ?? []}
        rowKey={(r) => r.id}
        columns={[
          {
            header: "Name",
            cell: (r) => <span className="font-medium">{r.display_name || (r.profiles as unknown as { full_name: string } | null)?.full_name}</span>,
          },
          { header: "Title", cell: (r) => r.title ?? "—", hideOnMobile: true },
          { header: "Role", cell: (r) => <Badge className="capitalize">{r.role}</Badge> },
          { header: "Joined", cell: (r) => formatDate(r.created_at, ws), hideOnMobile: true },
        ]}
      />
      {invites && invites.length ? (
        <div>
          <h2 className="mb-2 text-base font-semibold">Pending invites</h2>
          <DataTable
            rows={invites}
            rowKey={(r) => r.id}
            columns={[
              { header: "Email", cell: (r) => r.email },
              { header: "Role", cell: (r) => <Badge className="capitalize">{r.role}</Badge> },
              { header: "Expires", cell: (r) => formatDate(r.expires_at, ws) },
            ]}
          />
        </div>
      ) : null}
    </div>
  );
}
