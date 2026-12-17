import Link from "next/link";
import { DataTable } from "@/components/shared/data-table";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status";
import { Input } from "@/components/ui/input";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/tenant/format";
import { requireWorkspace } from "@/lib/tenant/server";
import { term } from "@/lib/tenant/terminology";
import { cn } from "@/lib/utils";

const TABS = [
  { key: "clients", label: "Current", types: ["client"] },
  { key: "past", label: "Past", types: ["past_client"] },
  { key: "leads", label: "Leads", types: ["lead"] },
  { key: "all", label: "All", types: ["client", "past_client", "lead", "supplier", "subcontractor", "other"] },
] as const;

export default async function ClientsPage({ searchParams }: { searchParams: Promise<{ tab?: string; q?: string }> }) {
  const sp = await searchParams;
  const { workspace: ws } = await requireWorkspace();
  const tab = TABS.find((t) => t.key === sp.tab) ?? TABS[0];
  const supabase = await createClient();
  let q = supabase
    .from("contacts")
    .select("id, full_name, company_name, email, phone, city, state, type, source, division_key, last_activity_at, created_at", { count: "exact" })
    .eq("workspace_id", ws.id)
    .in("type", [...tab.types])
    .order("created_at", { ascending: false })
    .limit(200);
  if (sp.q?.trim()) q = q.ilike("full_name", `%${sp.q.trim().replace(/[%_]/g, "")}%`);
  const { data, count } = await q;
  const divLabel = (k: string | null) => ws.divisions.find((d) => d.key === k)?.label ?? "—";
  const customers = `${term(ws.terminology, "customer")}s`;

  return (
    <div>
      <PageHeader title="Clients" description={`${count ?? 0} ${customers.toLowerCase()}`} />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="flex rounded-full bg-white p-1 text-sm shadow-sm">
          {TABS.map((t) => (
            <Link
              key={t.key}
              href={`/clients?tab=${t.key}`}
              className={cn("rounded-full px-3 py-1.5 text-ink-muted", t.key === tab.key && "bg-slate-900 text-white")}
            >
              {t.label}
            </Link>
          ))}
        </div>
        <form className="w-full sm:w-64">
          <input type="hidden" name="tab" value={tab.key} />
          <Input name="q" placeholder="Search by name" defaultValue={sp.q} />
        </form>
      </div>
      <DataTable
        rows={data ?? []}
        rowKey={(r) => r.id}
        columns={[
          {
            header: "Name",
            cell: (r) => (
              <Link href={`/clients/${r.id}`} className="font-medium text-ink hover:text-brand-primary">
                {r.full_name || r.company_name || "Unnamed"}
              </Link>
            ),
          },
          { header: "Contact", cell: (r) => <span className="text-ink-muted">{r.phone || r.email}</span>, hideOnMobile: true },
          { header: "Location", cell: (r) => [r.city, r.state].filter(Boolean).join(", ") || "—", hideOnMobile: true },
          { header: "Division", cell: (r) => divLabel(r.division_key), hideOnMobile: true },
          { header: "Type", cell: (r) => <StatusBadge status={r.type} /> },
          { header: "Added", cell: (r) => formatDate(r.created_at, ws), hideOnMobile: true },
        ]}
      />
    </div>
  );
}
