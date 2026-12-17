import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/tenant/format";
import { requireWorkspace } from "@/lib/tenant/server";

export default async function AnnouncementsPage() {
  const { workspace: ws } = await requireWorkspace();
  const supabase = await createClient();
  const { data } = await supabase
    .from("announcements")
    .select("id, title, body, audience, published_at")
    .eq("workspace_id", ws.id)
    .order("published_at", { ascending: false });
  return (
    <div>
      <PageHeader title="Announcements" description="Internal posts to the office and field." />
      <div className="space-y-3">
        {(data ?? []).length === 0 ? <Card className="text-sm text-ink-muted">No announcements yet.</Card> : null}
        {(data ?? []).map((a) => (
          <Card key={a.id}>
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-semibold">{a.title}</h2>
              <Badge>{a.audience === "all" ? "Everyone" : a.audience}</Badge>
            </div>
            <p className="mt-1 text-sm text-ink-muted">{a.body}</p>
            <p className="mt-2 text-xs text-ink-muted">{formatDate(a.published_at, ws)}</p>
          </Card>
        ))}
      </div>
    </div>
  );
}
