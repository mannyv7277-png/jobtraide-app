import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { DataTable } from "@/components/shared/data-table";
import { StatusBadge } from "@/components/shared/status";
import { CopyLink } from "@/components/shared/copy-link";
import { invoicePortalUrl, quotePortalUrl } from "@/lib/integrations/stripe";
import { Card, CardTitle } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatMoney, relativeTime } from "@/lib/tenant/format";
import { requireWorkspace } from "@/lib/tenant/server";
import { term } from "@/lib/tenant/terminology";

export default async function ClientDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { workspace: ws } = await requireWorkspace();
  const supabase = await createClient();
  const { data: c } = await supabase.from("contacts").select("*").eq("workspace_id", ws.id).eq("id", id).maybeSingle();
  if (!c) notFound();
  const [jobs, quotes, invoices, threads] = await Promise.all([
    supabase
      .from("jobs")
      .select("id, title, status, contract_value_cents, progress_pct, won_at")
      .eq("contact_id", id)
      .order("created_at", { ascending: false }),
    supabase.from("quotes").select("id, number, status, total_cents, created_at, public_token").eq("contact_id", id).order("created_at", { ascending: false }),
    supabase.from("invoices").select("id, number, status, amount_cents, due_on, stage_label, public_token").eq("contact_id", id).order("created_at", { ascending: false }),
    supabase
      .from("threads")
      .select("id, channel, status_label, last_message_preview, last_message_at")
      .eq("contact_id", id)
      .order("last_message_at", { ascending: false }),
  ]);
  const jobWord = term(ws.terminology, "job");
  const quoteWord = term(ws.terminology, "quote");

  return (
    <div className="space-y-5">
      <Link href="/clients" className="inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink">
        <ChevronLeft className="size-4" /> Clients
      </Link>
      <div className="grid gap-5 lg:grid-cols-3">
        <Card>
          <h1 className="text-xl font-semibold">{c.full_name || c.company_name}</h1>
          <div className="mt-1">
            <StatusBadge status={c.type} />
          </div>
          <dl className="mt-4 space-y-2 text-sm">
            {[
              ["Phone", c.phone],
              ["Email", c.email],
              ["Address", [c.address_line1, c.city, c.state, c.zip].filter(Boolean).join(", ")],
              ["Source", c.source],
              ["Division", ws.divisions.find((d) => d.key === c.division_key)?.label],
              ["SMS consent", c.sms_consent ? "Yes" : "No"],
              ["Opted out", c.sms_opted_out_at ? formatDate(c.sms_opted_out_at, ws) : "No"],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-3">
                <dt className="text-ink-muted">{k}</dt>
                <dd className="text-right">{v || "—"}</dd>
              </div>
            ))}
          </dl>
        </Card>
        <div className="space-y-5 lg:col-span-2">
          <div>
            <CardTitle className="mb-2">{jobWord}s</CardTitle>
            <DataTable
              rows={jobs.data ?? []}
              rowKey={(r) => r.id}
              empty={`No ${jobWord.toLowerCase()}s yet.`}
              columns={[
                { header: "Title", cell: (r) => <span className="font-medium">{r.title}</span> },
                { header: "Status", cell: (r) => <StatusBadge status={r.status} /> },
                { header: "Value", cell: (r) => formatMoney(r.contract_value_cents, ws) },
                { header: "Progress", cell: (r) => `${r.progress_pct}%`, hideOnMobile: true },
              ]}
            />
          </div>
          <div className="grid gap-5 xl:grid-cols-2">
            <div>
              <CardTitle className="mb-2">{quoteWord}s</CardTitle>
              <DataTable
                rows={quotes.data ?? []}
                rowKey={(r) => r.id}
                empty={`No ${quoteWord.toLowerCase()}s yet.`}
                columns={[
                  { header: "Number", cell: (r) => r.number },
                  { header: "Status", cell: (r) => <StatusBadge status={r.status} /> },
                  { header: "Total", cell: (r) => formatMoney(r.total_cents, ws) },
                  {
                    header: "Client link",
                    cell: (r) => (r.public_token && r.status !== "draft" && r.status !== "in_review" ? <CopyLink url={quotePortalUrl(ws, r.public_token)} /> : "—"),
                    hideOnMobile: true,
                  },
                ]}
              />
            </div>
            <div>
              <CardTitle className="mb-2">Invoices</CardTitle>
              <DataTable
                rows={invoices.data ?? []}
                rowKey={(r) => r.id}
                empty="No invoices yet."
                columns={[
                  { header: "Number", cell: (r) => `${r.number}${r.stage_label ? ` · ${r.stage_label}` : ""}` },
                  { header: "Status", cell: (r) => <StatusBadge status={r.status} /> },
                  { header: "Amount", cell: (r) => formatMoney(r.amount_cents, ws) },
                  {
                    header: "Payment link",
                    cell: (r) => (r.public_token && r.status !== "draft" && r.status !== "void" ? <CopyLink url={invoicePortalUrl(ws, r.public_token)} /> : "—"),
                    hideOnMobile: true,
                  },
                ]}
              />
            </div>
          </div>
          <div>
            <CardTitle className="mb-2">Conversations</CardTitle>
            <DataTable
              rows={threads.data ?? []}
              rowKey={(r) => r.id}
              empty="No conversations yet."
              columns={[
                { header: "Channel", cell: (r) => <span className="capitalize">{r.channel}</span> },
                { header: "Last message", cell: (r) => <span className="line-clamp-1 text-ink-muted">{r.last_message_preview}</span> },
                { header: "Status", cell: (r) => (r.status_label ? <StatusBadge status="open" label={r.status_label} /> : "—"), hideOnMobile: true },
                { header: "When", cell: (r) => (r.last_message_at ? relativeTime(r.last_message_at) : "—"), hideOnMobile: true },
              ]}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
