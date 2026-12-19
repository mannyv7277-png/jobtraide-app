import Link from "next/link";
import { DataTable } from "@/components/shared/data-table";
import { PageHeader } from "@/components/shared/page-header";
import { CopyLink } from "@/components/shared/copy-link";
import { StatusBadge } from "@/components/shared/status";
import { RecordPaymentDialog } from "@/components/invoices/record-payment-dialog";
import { balanceCents, invoicePortalUrl } from "@/lib/integrations/stripe";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatMoney, workspaceToday } from "@/lib/tenant/format";
import { canEditMoney, requireWorkspace } from "@/lib/tenant/server";
import { cn } from "@/lib/utils";

const FILTERS = [
  { key: "unpaid", label: "Unpaid", statuses: ["sent", "partially_paid", "overdue"] },
  { key: "overdue", label: "Overdue", statuses: ["sent", "partially_paid", "overdue"] },
  { key: "paid", label: "Paid", statuses: ["paid"] },
  { key: "all", label: "All", statuses: ["draft", "sent", "partially_paid", "paid", "overdue", "void"] },
] as const;

export default async function InvoicesPage({ searchParams }: { searchParams: Promise<{ filter?: string }> }) {
  const sp = await searchParams;
  const f = FILTERS.find((x) => x.key === sp.filter) ?? FILTERS[0];
  const { workspace: ws, role } = await requireWorkspace();
  const canRecord = canEditMoney(role);
  const today = workspaceToday(ws.timezone);
  const supabase = await createClient();
  let q = supabase
    .from("invoices")
    .select("id, number, stage_label, status, amount_cents, late_fee_cents, paid_cents, due_on, public_token, contacts(id, full_name), jobs(title)")
    .eq("workspace_id", ws.id)
    .in("status", [...f.statuses])
    .order("due_on", { ascending: true })
    .limit(200);
  if (f.key === "overdue") q = q.lt("due_on", today);
  const { data } = await q;
  const isOverdue = (r: { status: string; due_on: string | null }) =>
    r.status === "overdue" || (r.status !== "paid" && r.status !== "void" && !!r.due_on && r.due_on < today);

  return (
    <div>
      <PageHeader
        title="Invoices"
        description="Each invoice has a payment link. Online payments mark it paid automatically; use Record payment for checks, cash, Zelle or bank transfers."
      />
      <div className="mb-4 flex gap-2 text-sm">
        {FILTERS.map((x) => (
          <Link
            key={x.key}
            href={`/invoices?filter=${x.key}`}
            className={cn("rounded-full bg-white px-3 py-1.5 text-ink-muted shadow-sm", x.key === f.key && "bg-slate-900 text-white")}
          >
            {x.label}
          </Link>
        ))}
      </div>
      <DataTable
        rows={data ?? []}
        rowKey={(r) => r.id}
        columns={[
          { header: "Invoice", cell: (r) => <span className="font-medium">{r.number}</span> },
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
          {
            header: "Job",
            cell: (r) => [(r.jobs as unknown as { title: string } | null)?.title, r.stage_label].filter(Boolean).join(" · ") || "—",
            hideOnMobile: true,
          },
          { header: "Amount", cell: (r) => formatMoney(r.amount_cents, ws) },
          {
            header: "Balance",
            cell: (r) => (r.status === "void" || r.status === "draft" ? "—" : formatMoney(balanceCents(r), ws)),
            hideOnMobile: true,
          },
          { header: "Due", cell: (r) => (r.due_on ? formatDate(r.due_on, ws) : "—"), hideOnMobile: true },
          { header: "Status", cell: (r) => <StatusBadge status={isOverdue(r) ? "overdue" : r.status} /> },
          {
            header: "Payment link",
            cell: (r) =>
              r.public_token && r.status !== "draft" && r.status !== "void" ? <CopyLink url={invoicePortalUrl(ws, r.public_token)} label="Copy" /> : "—",
            hideOnMobile: true,
          },
          {
            header: "",
            cell: (r) =>
              canRecord && ["sent", "partially_paid", "overdue"].includes(r.status) && balanceCents(r) > 0 ? (
                <RecordPaymentDialog
                  invoiceId={r.id}
                  invoiceNumber={r.number}
                  balance={(balanceCents(r) / 100).toFixed(2)}
                  balanceLabel={formatMoney(balanceCents(r), ws)}
                  currency={ws.currency}
                  today={today}
                />
              ) : null,
          },
        ]}
      />
    </div>
  );
}
