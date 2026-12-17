import { DataTable } from "@/components/shared/data-table";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/tenant/format";
import { requireWorkspace } from "@/lib/tenant/server";

export default async function ActivityLogPage() {
  const { workspace: ws } = await requireWorkspace();
  const supabase = await createClient();
  const { data } = await supabase
    .from("activity_logs")
    .select("id, actor_type, action, summary, created_at, agents:actor_agent_id(name), profiles:actor_user_id(full_name)")
    .eq("workspace_id", ws.id)
    .order("created_at", { ascending: false })
    .limit(200);
  return (
    <div>
      <PageHeader title="Activity log" description="Every action by people, agents and the system." />
      <DataTable
        rows={data ?? []}
        rowKey={(r) => r.id}
        columns={[
          { header: "When", cell: (r) => <span className="whitespace-nowrap text-ink-muted">{formatDateTime(r.created_at, ws)}</span> },
          {
            header: "Actor",
            cell: (r) => (
              <Badge variant={r.actor_type === "agent" ? "ai" : "default"}>
                {(r.agents as unknown as { name: string } | null)?.name ?? (r.profiles as unknown as { full_name: string } | null)?.full_name ?? r.actor_type}
              </Badge>
            ),
          },
          { header: "What happened", cell: (r) => r.summary },
          { header: "Action", cell: (r) => <code className="text-xs text-ink-muted">{r.action}</code>, hideOnMobile: true },
        ]}
      />
    </div>
  );
}
