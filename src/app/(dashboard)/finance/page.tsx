import { PageHeader } from "@/components/shared/page-header";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";
import { formatMoney, workspaceToday } from "@/lib/tenant/format";
import { requireWorkspace } from "@/lib/tenant/server";

export default async function FinancePage() {
  const { workspace: ws } = await requireWorkspace();
  const supabase = await createClient();
  const today = workspaceToday(ws.timezone);
  const monthStart = `${today.slice(0, 7)}-01`;
  const [{ data: open }, { data: paid }] = await Promise.all([
    supabase.from("invoices").select("amount_cents, paid_cents, due_on, status").eq("workspace_id", ws.id).in("status", ["sent", "partially_paid", "overdue"]),
    supabase.from("payments").select("amount_cents, received_at").eq("workspace_id", ws.id).gte("received_at", monthStart),
  ]);
  const buckets = { current: 0, d1_30: 0, d31_60: 0, d61_90: 0, d90: 0 };
  let outstanding = 0;
  let overdue = 0;
  for (const i of open ?? []) {
    const due = Number(i.amount_cents) - Number(i.paid_cents);
    outstanding += due;
    const days = i.due_on ? Math.floor((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${i.due_on}T12:00:00Z`)) / 86_400_000) : 0;
    if (days <= 0) buckets.current += due;
    else {
      overdue += due;
      if (days <= 30) buckets.d1_30 += due;
      else if (days <= 60) buckets.d31_60 += due;
      else if (days <= 90) buckets.d61_90 += due;
      else buckets.d90 += due;
    }
  }
  const paidThisMonth = (paid ?? []).reduce((s, p) => s + Number(p.amount_cents), 0);

  return (
    <div className="space-y-5">
      <PageHeader title="Finance" description="Cash overview from your invoices and payments." />
      <div className="grid gap-4 sm:grid-cols-3">
        {[
          ["Outstanding", outstanding, "across all unpaid invoices"],
          ["Overdue", overdue, "past their due date"],
          ["Paid this month", paidThisMonth, "payments received"],
        ].map(([label, value, sub]) => (
          <Card key={label as string}>
            <CardDescription>{label}</CardDescription>
            <p className="mt-1 text-2xl font-semibold tabular-nums">{formatMoney(value as number, ws)}</p>
            <p className="text-xs text-ink-muted">{sub}</p>
          </Card>
        ))}
      </div>
      <Card>
        <CardTitle>Aging</CardTitle>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
          {[
            ["Current", buckets.current],
            ["1–30 days", buckets.d1_30],
            ["31–60 days", buckets.d31_60],
            ["61–90 days", buckets.d61_90],
            ["90+ days", buckets.d90],
          ].map(([label, v]) => (
            <div key={label as string} className="rounded-2xl bg-slate-50 p-3">
              <p className="text-xs text-ink-muted">{label}</p>
              <p className="mt-1 font-semibold tabular-nums">{formatMoney(v as number, ws)}</p>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
