import { createHmac, timingSafeEqual } from "node:crypto";
import type { WebsiteLead } from "./leads";

/** Meta signs webhook bodies with the app secret: X-Hub-Signature-256: sha256=<hex>. */
export function verifyMetaSignature(rawBody: string, header: string | null, secret: string): boolean {
  if (!header?.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest();
  const given = Buffer.from(header.slice(7), "hex");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

type FieldMap = Record<string, string | undefined>;

function toLead(f: FieldMap, externalId: string | undefined): WebsiteLead {
  const name = f.full_name ?? ([f.first_name, f.last_name].filter(Boolean).join(" ") || undefined);
  return {
    name,
    email: f.email || undefined,
    phone: f.phone_number ?? f.phone,
    zip: f.postal_code ?? f.zip_code ?? f.zip,
    service: f.service ?? f.what_service_do_you_need,
    message: f.message ?? f.comments,
    external_id: externalId,
    // Lead-ad forms collect contact consent on the platform; SMS consent still needs its own opt-in.
    sms_consent: false,
  };
}

/** Meta leadgen field_data: [{name, values:[...]}] → our lead shape. */
export function metaFieldsToLead(fieldData: { name: string; values?: string[] }[], leadgenId?: string): WebsiteLead {
  const f: FieldMap = {};
  for (const d of fieldData ?? []) f[d.name.toLowerCase()] = d.values?.[0];
  return toLead(f, leadgenId);
}

/** Google Ads lead form webhook: user_column_data [{column_id, string_value}]. */
export function googleColumnsToLead(cols: { column_id: string; string_value?: string; column_name?: string }[], leadId?: string): WebsiteLead {
  const f: FieldMap = {};
  for (const c of cols ?? []) {
    const key = c.column_id.toLowerCase();
    f[key] = c.string_value;
  }
  return toLead(f, leadId);
}
