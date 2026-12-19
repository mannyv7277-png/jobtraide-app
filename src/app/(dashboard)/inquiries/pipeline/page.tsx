import Link from "next/link";
import { DataTable } from "@/components/shared/data-table";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status";
import { InboxPipelineToggle } from "@/components/inbox/view-toggle";
import { createClient } from "@/lib/supabase/server";
import { formatMoney, relativeTime } from "@/lib/tenant/format";
import { requireWorkspace } from "@/lib/tenant/server";
import { cn } from "@/lib/utils";

const SOURCE_LABEL: Record<string, string> = {
  website: "Website",
  meta_ads: "Meta ads",
  google_lsa: "Google LSA",
  missed_call: "Missed call",
  referral: "Referral",
  whatsapp: "WhatsApp",
};

/** Inquiries by pipeline stage. The conversation inbox (Screen 7) lives at /inquiries. */
export default async function EnquiriesPipelinePage({ searchParams }: { searchParams: Promise<{ stage?: string }> }) {
  const sp = await searchParams;
  const { workspace: ws } = await requireWorkspace();
  const supabase = await createClient();
  const { data: stages } = await supabase.from("pipeline_stages").select("id, key, label, is_won, is_lost").eq("workspace_id", ws.id).order("position");
  const stage = stages?.find((s) => s.key === sp.stage);
  let q = supabase
    .from("enquiries")
    .select("id, summary, division_key, estimated_value_cents, qualification_score, created_at, stage_id, contacts(id, full_name, source)", { count: "exact" })
    .eq("workspace_id", ws.id)
    .order("created_at", { ascending: false })
    .limit(200);
  if (stage) q = q.eq("stage_id", stage.id);
  const { data, count } = await q;
  const stageById = new Map((stages ?? []).map((s) => [s.id, s]));

  return (
    <div>
      <PageHeader
        title="Inquiries"
        description={`${count ?? 0} inquiries${stage ? ` in ${stage.label}` : ""}`}
        actions={<InboxPipelineToggle active="pipeline" />}
      />
      <div className="mb-4 flex gap-2 overflow-x-auto pb-1 text-sm">
        <Link
          href="/inquiries/pipeline"
          className={cn("whitespace-nowrap rounded-full bg-white px-3 py-1.5 text-ink-muted shadow-sm", !stage && "bg-slate-900 text-white")}
        >
          All
        </Link>
        {(stages ?? []).map((s) => (
          <Link
            key={s.id}
            href={`/inquiries/pipeline?stage=${s.key}`}
            className={cn("whitespace-nowrap rounded-full bg-white px-3 py-1.5 text-ink-muted shadow-sm", stage?.id === s.id && "bg-slate-900 text-white")}
          >
            {s.label}
          </Link>
        ))}
      </div>
      <DataTable
        rows={data ?? []}
        rowKey={(r) => r.id}
        columns={[
          {
            header: "Contact",
            cell: (r) => {
              const c = r.contacts as unknown as { id: string; full_name: string | null; source: string | null } | null;
              return c ? (
                <Link href={`/clients/${c.id}`} className="font-medium hover:text-brand-primary">
                  {c.full_name}
                </Link>
              ) : (
                "—"
              );
            },
          },
          { header: "Source", cell: (r) => SOURCE_LABEL[(r.contacts as unknown as { source: string } | null)?.source ?? ""] ?? "—", hideOnMobile: true },
          { header: "Division", cell: (r) => ws.divisions.find((d) => d.key === r.division_key)?.label ?? "—", hideOnMobile: true },
          {
            header: "Stage",
            cell: (r) => {
              const s = r.stage_id ? stageById.get(r.stage_id) : null;
              return s ? <StatusBadge status={s.is_won ? "won" : s.is_lost ? "lost" : "open"} label={s.label} /> : "—";
            },
          },
          { header: "Value", cell: (r) => (r.estimated_value_cents ? formatMoney(r.estimated_value_cents, ws) : "—") },
          { header: "Score", cell: (r) => r.qualification_score ?? "—", hideOnMobile: true },
          { header: "Received", cell: (r) => relativeTime(r.created_at), hideOnMobile: true },
        ]}
      />
    </div>
  );
}
