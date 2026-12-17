import Link from "next/link";
import { redirect } from "next/navigation";
import { Plus } from "lucide-react";
import { DataTable } from "@/components/shared/data-table";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getTradePreset } from "@/config/trade-presets";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/tenant/format";
import { openWorkspace } from "./actions";

export default async function AdminWorkspacesPage() {
  const supabase = await createClient();
  const [{ data: workspaces }, { data: seats }] = await Promise.all([
    supabase
      .from("workspaces")
      .select("id, name, slug, trade_preset, supervisor_mode, plan_name, seat_limit, is_demo, created_at, custom_domain")
      .order("created_at", { ascending: false }),
    supabase.from("v_seat_usage").select("workspace_id, seats_used"),
  ]);
  const used = new Map((seats ?? []).map((s) => [s.workspace_id, s.seats_used]));

  async function open(formData: FormData) {
    "use server";
    await openWorkspace(String(formData.get("id")));
    redirect("/overview");
  }

  return (
    <div>
      <PageHeader
        title="Workspaces"
        description={`${workspaces?.length ?? 0} tenants on this deployment`}
        actions={
          <Button asChild>
            <Link href="/admin/workspaces/new">
              <Plus /> New workspace
            </Link>
          </Button>
        }
      />
      <DataTable
        rows={workspaces ?? []}
        rowKey={(r) => r.id}
        columns={[
          {
            header: "Workspace",
            cell: (r) => (
              <div>
                <p className="font-medium">
                  {r.name} {r.is_demo ? <Badge>demo</Badge> : null}
                </p>
                <p className="text-xs text-ink-muted">{r.custom_domain ?? r.slug}</p>
              </div>
            ),
          },
          { header: "Trade", cell: (r) => getTradePreset(r.trade_preset).label, hideOnMobile: true },
          { header: "Seats", cell: (r) => `${used.get(r.id) ?? 0} / ${r.seat_limit}` },
          {
            header: "Supervisor",
            cell: (r) => (
              <Badge variant={r.supervisor_mode === "autopilot" ? "success" : r.supervisor_mode === "paused" ? "danger" : "warning"}>
                {r.supervisor_mode.replace(/_/g, " ")}
              </Badge>
            ),
            hideOnMobile: true,
          },
          { header: "Created", cell: (r) => formatDate(r.created_at), hideOnMobile: true },
          {
            header: "",
            cell: (r) => (
              <form action={open}>
                <input type="hidden" name="id" value={r.id} />
                <Button size="sm" variant="outline">
                  Open
                </Button>
              </form>
            ),
          },
        ]}
      />
    </div>
  );
}
