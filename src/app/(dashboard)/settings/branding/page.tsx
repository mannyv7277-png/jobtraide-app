import { BrandingForm } from "@/components/settings/branding-form";
import { resolveBranding } from "@/lib/tenant/branding";
import { canManage, requireWorkspace } from "@/lib/tenant/server";

export default async function BrandingSettingsPage() {
  const { workspace: ws, role } = await requireWorkspace();
  return <BrandingForm disabled={!canManage(role)} branding={resolveBranding({ app_name: ws.name, ...ws.branding })} />;
}
