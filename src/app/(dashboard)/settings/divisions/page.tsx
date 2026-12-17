import { DivisionsForm } from "@/components/settings/divisions-form";
import { DEFAULT_TERMINOLOGY } from "@/lib/tenant/terminology";
import { canManage, requireWorkspace } from "@/lib/tenant/server";

export default async function DivisionsSettingsPage() {
  const { workspace: ws, role } = await requireWorkspace();
  return <DivisionsForm disabled={!canManage(role)} divisions={ws.divisions} terminology={{ ...DEFAULT_TERMINOLOGY, ...ws.terminology }} />;
}
