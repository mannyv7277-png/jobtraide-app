import { CopyField } from "@/components/integrations/integration-forms";
import { DomainButtons, DomainInput } from "@/components/settings/domains-forms";
import { StatusBadge } from "@/components/shared/status";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { integrationsMode } from "@/lib/channels";
import { cnameTarget, platformHost, type DomainState, type EmailDomainState } from "@/lib/domains";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/tenant/format";
import { canManage, requireWorkspace } from "@/lib/tenant/server";

/** Custom app address (CNAME) and email sending domain (SPF/DKIM) with DNS checks. */
export default async function DomainsSettingsPage() {
  const { workspace: ws, role } = await requireWorkspace();
  const disabled = !canManage(role);
  const supabase = await createClient();
  const { data } = await supabase.from("workspaces").select("slug, custom_domain, settings").eq("id", ws.id).single();
  const settings = (data?.settings ?? {}) as { custom_domain_state?: DomainState; email_domain?: EmailDomainState };
  const cd = settings.custom_domain_state ?? {};
  const email = settings.email_domain ?? {};
  const pending = cd.pending ?? null;
  const platform = platformHost(data?.slug ?? ws.slug);
  const mock = integrationsMode() !== "live";

  return (
    <div className="space-y-5">
      <Card className="space-y-4">
        <CardHeader className="mb-0">
          <div>
            <CardTitle>App address</CardTitle>
            <CardDescription>
              {platform ? (
                <>
                  Your team and clients can always use <span className="font-medium text-ink">{platform}</span>. Add your own address to use your brand instead.
                </>
              ) : (
                "Add your own address so the app and client links use your brand."
              )}
            </CardDescription>
          </div>
          {data?.custom_domain ? <StatusBadge status="paid" label="Live" /> : pending ? <StatusBadge status={cd.status === "failed" ? "overdue" : "in_review"} label={cd.status === "failed" ? "Not found yet" : "Waiting for DNS"} /> : null}
        </CardHeader>
        {data?.custom_domain ? (
          <p className="text-sm text-ink">
            Live at <span className="font-medium">https://{data.custom_domain}</span>
            {cd.checked_at ? <span className="text-ink-muted"> · verified {formatDateTime(cd.checked_at, ws)}</span> : null}
          </p>
        ) : null}
        <DomainInput kind="custom" value={pending ?? ""} disabled={disabled} />
        {pending ? (
          <div className="space-y-3 rounded-2xl bg-slate-50 p-4">
            <p className="text-sm text-ink">Add this record where you manage DNS for {pending}, then press Check DNS.</p>
            <div className="grid gap-3 sm:grid-cols-3">
              <CopyField label="Type" value="CNAME" />
              <CopyField label="Name (host)" value={pending} />
              <CopyField label="Value" value={cnameTarget()} />
            </div>
            {cd.status === "failed" && cd.detail ? <p className="text-xs text-red-700">{cd.detail}</p> : null}
          </div>
        ) : null}
        {cd.status === "verified" && cd.detail ? <p className="text-xs text-amber-800">{cd.detail}</p> : null}
        <DomainButtons kind="custom" canCheck={!!pending} canRemove={!!(pending || data?.custom_domain)} disabled={disabled} />
      </Card>

      <Card className="space-y-4">
        <CardHeader className="mb-0">
          <div>
            <CardTitle>Email sending domain</CardTitle>
            <CardDescription>Verify your domain so quotes, invoices and agent emails come from your own address and land in the inbox.</CardDescription>
          </div>
          {email.name ? (
            <StatusBadge status={email.status === "verified" ? "paid" : email.status === "failed" ? "overdue" : "in_review"} label={email.status === "verified" ? "Verified" : email.status === "failed" ? "Failed" : "Pending"} />
          ) : null}
        </CardHeader>
        <DomainInput kind="email" value={email.name ?? ""} disabled={disabled} />
        {email.records?.length ? (
          <div className="overflow-x-auto rounded-2xl bg-slate-50 p-4">
            <table className="w-full min-w-[560px] text-xs">
              <caption className="mb-2 text-left text-sm text-ink">Add these DNS records{email.mock ? " (example records in mock mode)" : ""}:</caption>
              <thead>
                <tr className="text-left text-ink-muted">
                  <th scope="col" className="py-1 pr-3 font-medium">Type</th>
                  <th scope="col" className="py-1 pr-3 font-medium">Name</th>
                  <th scope="col" className="py-1 pr-3 font-medium">Value</th>
                  <th scope="col" className="py-1 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {email.records.map((r, i) => (
                  <tr key={i} className="border-t border-slate-200 align-top">
                    <td className="py-1.5 pr-3">{r.type}{r.priority != null ? ` ${r.priority}` : ""}</td>
                    <td className="py-1.5 pr-3 font-mono break-all">{r.name}</td>
                    <td className="py-1.5 pr-3 font-mono break-all">{r.value}</td>
                    <td className="py-1.5">{r.status ?? "pending"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        {email.checked_at ? <p className="text-xs text-ink-muted">Last checked {formatDateTime(email.checked_at, ws)}</p> : null}
        <DomainButtons kind="email" canCheck={!!email.name && email.status !== "verified"} canRemove={!!email.name} disabled={disabled} />
        {mock ? <p className="text-xs text-ink-muted">Mock mode: Check marks the domain verified without looking up DNS.</p> : null}
      </Card>
    </div>
  );
}
