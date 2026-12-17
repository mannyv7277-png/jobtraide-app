import { DataTable } from "@/components/shared/data-table";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";
import { formatDate, workspaceToday } from "@/lib/tenant/format";
import { requireWorkspace } from "@/lib/tenant/server";
import { term } from "@/lib/tenant/terminology";

export default async function FieldTeamPage() {
  const { workspace: ws } = await requireWorkspace();
  const supabase = await createClient();
  const today = workspaceToday(ws.timezone);
  const [members, assignments, subs] = await Promise.all([
    supabase
      .from("field_team_members")
      .select("id, full_name, role_title, crew_name, phone, active")
      .eq("workspace_id", ws.id)
      .order("crew_name")
      .order("full_name"),
    supabase.from("job_assignments").select("id, task_label, field_member_id, jobs(title)").eq("workspace_id", ws.id).eq("work_date", today),
    supabase
      .from("subcontractors")
      .select("id, company_name, trade, contact_name, phone, coi_expires_on, license_expires_on")
      .eq("workspace_id", ws.id)
      .order("coi_expires_on"),
  ]);
  const label = term(ws.terminology, "field_team");
  const byMember = new Map((assignments.data ?? []).map((a) => [a.field_member_id, a]));
  const crews = new Map<string, NonNullable<typeof members.data>>();
  for (const m of members.data ?? []) {
    const k = m.crew_name ?? "Unassigned";
    crews.set(k, [...(crews.get(k) ?? []), m]);
  }
  const daysUntil = (d: string | null) =>
    d ? Math.round((new Date(`${d}T12:00:00Z`).getTime() - new Date(`${today}T12:00:00Z`).getTime()) / 86_400_000) : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title={label}
        description={`${crews.size} ${crews.size === 1 ? "group" : "groups"} · ${(members.data ?? []).filter((m) => m.active).length} active people`}
      />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {[...crews.entries()].map(([crew, people]) => (
          <Card key={crew}>
            <CardTitle>{crew}</CardTitle>
            <CardDescription className="mt-0.5">{people.length} people</CardDescription>
            <ul className="mt-3 divide-y divide-slate-100">
              {people.map((p) => {
                const a = byMember.get(p.id);
                return (
                  <li key={p.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                    <div>
                      <p className="font-medium">{p.full_name}</p>
                      <p className="text-xs text-ink-muted">{p.role_title}</p>
                    </div>
                    {a ? (
                      <span className="text-right text-xs text-ink-muted">
                        <span className="mr-1 inline-block size-1.5 rounded-full bg-brand-success align-middle" />
                        {(a.jobs as unknown as { title: string } | null)?.title} · {a.task_label}
                      </span>
                    ) : (
                      <span className="text-xs text-ink-muted">Not on site</span>
                    )}
                  </li>
                );
              })}
            </ul>
          </Card>
        ))}
      </div>
      <div>
        <h2 className="mb-2 text-base font-semibold">Subcontractors</h2>
        <DataTable
          rows={subs.data ?? []}
          rowKey={(r) => r.id}
          empty="No subcontractors yet."
          columns={[
            { header: "Company", cell: (r) => <span className="font-medium">{r.company_name}</span> },
            { header: "Trade", cell: (r) => r.trade ?? "—" },
            { header: "Contact", cell: (r) => [r.contact_name, r.phone].filter(Boolean).join(" · "), hideOnMobile: true },
            {
              header: "Insurance (COI)",
              cell: (r) => {
                const d = daysUntil(r.coi_expires_on);
                if (d === null) return "—";
                return d <= 30 ? (
                  <StatusBadge status={d < 0 ? "overdue" : "in_review"} label={d < 0 ? "Expired" : `Expires in ${d} days`} />
                ) : (
                  formatDate(r.coi_expires_on!, ws)
                );
              },
            },
            { header: "License", cell: (r) => (r.license_expires_on ? formatDate(r.license_expires_on, ws) : "—"), hideOnMobile: true },
          ]}
        />
      </div>
    </div>
  );
}
