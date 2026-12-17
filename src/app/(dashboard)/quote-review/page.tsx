import Link from "next/link";
import { DataTable } from "@/components/shared/data-table";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status";
import { createClient } from "@/lib/supabase/server";
import { formatMoney, relativeTime } from "@/lib/tenant/format";
import { requireWorkspace } from "@/lib/tenant/server";
import { term } from "@/lib/tenant/terminology";

export default async function QuoteReviewPage() {
  const { workspace: ws } = await requireWorkspace();
  const supabase = await createClient();
  const { data } = await supabase
    .from("quotes")
    .select("id, number, status, total_cents, margin_pct, created_at, contacts(id, full_name), profiles:prepared_by_user_id(full_name)")
    .eq("workspace_id", ws.id)
    .eq("status", "in_review")
    .order("created_at", { ascending: true });
  const word = term(ws.terminology, "quote");

  return (
    <div>
      <PageHeader
        title={`${word} review`}
        description={`${data?.length ?? 0} ${word.toLowerCase()}s waiting for review. Approving and sending goes through the Supervisor in Phase 2.`}
      />
      <DataTable
        rows={data ?? []}
        rowKey={(r) => r.id}
        empty={`No ${word.toLowerCase()}s waiting for review.`}
        columns={[
          { header: word, cell: (r) => <span className="font-medium">{r.number}</span> },
          {
            header: "Client",
            cell: (r) => {
              const c = r.contacts as unknown as { id: string; full_name: string } | null;
              return c ? (
                <Link href={`/clients/${c.id}`} className="hover:text-brand-primary">
                  {c.full_name}
                </Link>
              ) : (
                "—"
              );
            },
          },
          { header: "Total", cell: (r) => formatMoney(r.total_cents, ws) },
          { header: "Margin", cell: (r) => (r.margin_pct != null ? `${r.margin_pct}%` : "—"), hideOnMobile: true },
          { header: "Prepared by", cell: (r) => (r.profiles as unknown as { full_name: string } | null)?.full_name ?? "—", hideOnMobile: true },
          { header: "Waiting", cell: (r) => relativeTime(r.created_at), hideOnMobile: true },
          { header: "Status", cell: (r) => <StatusBadge status={r.status} label="In review" /> },
        ]}
      />
    </div>
  );
}
