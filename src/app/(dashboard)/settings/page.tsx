import { CompanyForm } from "@/components/settings/company-form";
import { createClient } from "@/lib/supabase/server";
import { canManage, requireWorkspace } from "@/lib/tenant/server";
import { getTradePreset } from "@/config/trade-presets";

export default async function CompanySettingsPage() {
  const { workspace: ws, role } = await requireWorkspace();
  const supabase = await createClient();
  const { data } = await supabase.from("workspaces").select("service_area, quiet_hours, slug, custom_domain").eq("id", ws.id).single();
  const area = (data?.service_area ?? {}) as { center_zip?: string; radius_miles?: number };
  const quiet = (data?.quiet_hours ?? {}) as { start?: string; end?: string };
  return (
    <CompanyForm
      disabled={!canManage(role)}
      values={{
        name: ws.name,
        owner_display_name: ws.owner_display_name ?? "",
        currency: ws.currency,
        locale: ws.locale,
        timezone: ws.timezone,
        center_zip: area.center_zip ?? "",
        radius_miles: area.radius_miles ?? 25,
        quiet_start: quiet.start ?? "21:00",
        quiet_end: quiet.end ?? "08:00",
      }}
      meta={{ slug: data?.slug ?? ws.slug, customDomain: data?.custom_domain ?? null, preset: getTradePreset(ws.trade_preset).label }}
    />
  );
}
