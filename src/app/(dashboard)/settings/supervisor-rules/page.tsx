import { RulesList } from "@/components/settings/rules-list";
import { Card } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";
import { canManage, requireWorkspace } from "@/lib/tenant/server";

export default async function SupervisorRulesPage() {
  const { workspace: ws, role } = await requireWorkspace();
  const supabase = await createClient();
  const { data } = await supabase.from("supervisor_rules").select("id, key, label, description, enabled, config").eq("workspace_id", ws.id).order("position");
  return (
    <Card>
      <p className="mb-3 text-sm text-ink-muted">
        The Supervisor checks these before any agent sends a message or changes a record. Discounts, late fees and orders always need your OK, whatever these
        say.
      </p>
      <RulesList rules={(data ?? []).map((r) => ({ ...r, config: (r.config as Record<string, unknown>) ?? {} }))} canManage={canManage(role)} />
    </Card>
  );
}
