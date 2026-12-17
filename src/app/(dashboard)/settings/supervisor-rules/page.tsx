import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { createClient } from "@/lib/supabase/server";
import { requireWorkspace } from "@/lib/tenant/server";

export default async function SupervisorRulesPage() {
  const { workspace: ws } = await requireWorkspace();
  const supabase = await createClient();
  const { data } = await supabase.from("supervisor_rules").select("id, label, description, enabled").eq("workspace_id", ws.id).order("position");
  return (
    <Card>
      <p className="mb-3 text-sm text-ink-muted">These rules are enforced by the Supervisor. Editing them arrives with the Supervisor screen in Phase 2.</p>
      <ul className="divide-y divide-slate-100">
        {(data ?? []).map((r) => (
          <li key={r.id} className="flex items-center justify-between gap-3 py-3">
            <div>
              <p className="text-sm font-medium">{r.label}</p>
              <p className="text-xs text-ink-muted">{r.description}</p>
            </div>
            <Badge variant={r.enabled ? "success" : "default"}>{r.enabled ? "On" : "Off"}</Badge>
          </li>
        ))}
      </ul>
    </Card>
  );
}
