import "server-only";
import { promises as dns } from "node:dns";
import { integrationsMode } from "@/lib/channels";
import { db } from "@/lib/supervisor/store";
import type { Json } from "@/types/database";

/**
 * Phase 4: tenant custom domains and email sending domains.
 *
 * Custom domain: the owner enters crm.theircompany.com, adds a CNAME to the platform, and presses
 * Check. Only once DNS points at the platform does it become workspaces.custom_domain (so nobody can
 * claim a domain they don't control). In live mode with CF_SAAS_API_TOKEN + CF_SAAS_ZONE_ID the
 * domain is also added as a Cloudflare for SaaS custom hostname so it gets a certificate.
 *
 * Email domain: registered with Resend (live) to get SPF/DKIM records, then verified. Mock mode
 * shows example records and marks the domain verified on Check, so the flow can be demoed.
 */
const HOST = /^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

export function normalizeDomain(input: string): string | null {
  const d = input
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/[/?#].*$/, "")
    .replace(/\.$/, "");
  return HOST.test(d) ? d : null;
}

/** Where tenants point their CNAME: the Cloudflare for SaaS fallback origin (docs/DEPLOYMENT.md). */
export function cnameTarget(): string {
  const root = process.env.PLATFORM_ROOT_DOMAIN;
  return (process.env.CUSTOM_DOMAIN_CNAME_TARGET || (root ? `customers.${root}` : "customers.example.com")).toLowerCase();
}

export interface DomainState {
  pending?: string | null;
  status?: "pending" | "verified" | "failed";
  checked_at?: string | null;
  detail?: string | null;
}

export interface EmailDomainRecord {
  record: string;
  type: string;
  name: string;
  value: string;
  priority?: number;
  status?: string;
}
export interface EmailDomainState {
  name?: string;
  resend_id?: string | null;
  status?: "pending" | "verified" | "failed";
  records?: EmailDomainRecord[];
  checked_at?: string;
  mock?: boolean;
}

async function loadSettings(workspaceId: string) {
  const { data } = await db().from("workspaces").select("slug, settings, custom_domain").eq("id", workspaceId).single();
  return { slug: data!.slug, custom_domain: data!.custom_domain, settings: (data?.settings ?? {}) as Record<string, unknown> };
}

async function patchSettings(workspaceId: string, patch: Record<string, unknown>, extra: { custom_domain?: string | null } = {}) {
  const { settings } = await loadSettings(workspaceId);
  const { error } = await db()
    .from("workspaces")
    .update({ settings: { ...settings, ...patch } as NonNullable<Json>, ...extra })
    .eq("id", workspaceId);
  if (error) throw new Error(error.code === "23505" ? "That domain is already used by another workspace." : error.message);
}

export function platformHost(slug: string): string | null {
  const root = process.env.PLATFORM_ROOT_DOMAIN;
  return root ? `${slug}.${root}`.toLowerCase() : null;
}

/** What the domain's CNAME points at, or why it couldn't be read. */
export async function lookupCname(domain: string): Promise<{ targets: string[]; error?: string }> {
  try {
    const targets = (await dns.resolveCname(domain)).map((t) => t.toLowerCase().replace(/\.$/, ""));
    return { targets };
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    return { targets: [], error: code === "ENODATA" || code === "ENOTFOUND" ? "No CNAME record found yet." : `DNS lookup failed (${code ?? "error"}).` };
  }
}

export async function setPendingCustomDomain(workspaceId: string, input: string): Promise<{ ok: true; domain: string } | { ok: false; error: string }> {
  const domain = normalizeDomain(input);
  if (!domain) return { ok: false, error: "Enter a domain like crm.yourcompany.com" };
  const root = process.env.PLATFORM_ROOT_DOMAIN?.toLowerCase();
  if (root && (domain === root || domain.endsWith(`.${root}`))) return { ok: false, error: "Use your own domain, not a platform address." };
  const { data: taken } = await db().from("workspaces").select("id").ilike("custom_domain", domain).neq("id", workspaceId).maybeSingle();
  if (taken) return { ok: false, error: "That domain is already used by another workspace." };
  await patchSettings(workspaceId, { custom_domain_state: { pending: domain, status: "pending", checked_at: null, detail: null } satisfies DomainState });
  return { ok: true, domain };
}

/** Cloudflare for SaaS custom hostnames: gives a verified tenant domain a certificate. */
function cloudflareSaas(): { token: string; zone: string } | null {
  const token = process.env.CF_SAAS_API_TOKEN;
  const zone = process.env.CF_SAAS_ZONE_ID;
  if (!token || !zone || integrationsMode() !== "live") return null;
  return { token, zone };
}

async function cloudflareApi(path: string, token: string, init: { method?: string; body?: unknown } = {}) {
  return fetch(`https://api.cloudflare.com/client/v4${path}`, {
    method: init.method ?? "GET",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
}

async function addCustomHostname(domain: string): Promise<string | null> {
  const cf = cloudflareSaas();
  if (!cf) return null;
  const res = await cloudflareApi(`/zones/${encodeURIComponent(cf.zone)}/custom_hostnames`, cf.token, {
    method: "POST",
    body: { hostname: domain, ssl: { method: "http", type: "dv" } },
  });
  if (res.ok || res.status === 409) return null;
  const body = (await res.json().catch(() => null)) as { errors?: { code?: number }[] } | null;
  // 1406: hostname already exists on this zone.
  if (body?.errors?.some((e) => e.code === 1406)) return null;
  return `Cloudflare didn't accept the domain (${res.status}). The certificate may need adding by hand.`;
}

async function removeCustomHostname(domain: string): Promise<void> {
  const cf = cloudflareSaas();
  if (!cf) return;
  const zone = encodeURIComponent(cf.zone);
  const res = await cloudflareApi(`/zones/${zone}/custom_hostnames?hostname=${encodeURIComponent(domain)}`, cf.token);
  if (!res.ok) return;
  const body = (await res.json().catch(() => null)) as { result?: { id: string }[] } | null;
  for (const h of body?.result ?? []) {
    await cloudflareApi(`/zones/${zone}/custom_hostnames/${encodeURIComponent(h.id)}`, cf.token, { method: "DELETE" });
  }
}

/** Check DNS for the pending domain; on success it becomes the workspace's custom domain. */
export async function verifyCustomDomain(workspaceId: string): Promise<DomainState & { domain?: string }> {
  const { slug, settings } = await loadSettings(workspaceId);
  const state = (settings.custom_domain_state ?? {}) as DomainState;
  const domain = state.pending;
  if (!domain) return { status: "failed", detail: "Add a domain first." };
  const { targets, error } = await lookupCname(domain);
  const accepted = [cnameTarget(), platformHost(slug)].filter(Boolean) as string[];
  const ok = targets.some((t) => accepted.includes(t));
  const now = new Date().toISOString();
  if (!ok) {
    const detail = error ?? `CNAME points at ${targets.join(", ")}, expected ${accepted[0]}.`;
    const next: DomainState = { ...state, status: "failed", checked_at: now, detail };
    await patchSettings(workspaceId, { custom_domain_state: next });
    return { ...next, domain };
  }
  const certError = await addCustomHostname(domain);
  const next: DomainState = { pending: null, status: "verified", checked_at: now, detail: certError };
  await patchSettings(workspaceId, { custom_domain_state: next }, { custom_domain: domain });
  return { ...next, domain };
}

export async function removeCustomDomain(workspaceId: string) {
  const { data } = await db().from("workspaces").select("custom_domain").eq("id", workspaceId).maybeSingle();
  if (data?.custom_domain) await removeCustomHostname(data.custom_domain);
  await patchSettings(workspaceId, { custom_domain_state: {} }, { custom_domain: null });
}

// ---- Email sending domain (Resend) ----

const resendLive = () => integrationsMode() === "live" && !!process.env.RESEND_API_KEY;

async function resend<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const res = await fetch(`https://api.resend.com${path}`, {
    method: init?.method ?? "GET",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: init?.body ? JSON.stringify(init.body) : undefined,
  });
  if (!res.ok) throw new Error(`Resend ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return (await res.json()) as T;
}

function mockRecords(domain: string): EmailDomainRecord[] {
  return [
    { record: "SPF", type: "MX", name: `send.${domain}`, value: "feedback-smtp.us-east-1.amazonses.com", priority: 10 },
    { record: "SPF", type: "TXT", name: `send.${domain}`, value: "v=spf1 include:amazonses.com ~all" },
    { record: "DKIM", type: "TXT", name: `resend._domainkey.${domain}`, value: "p=MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQC(demo-key)" },
  ];
}

export async function addEmailDomain(workspaceId: string, input: string): Promise<{ ok: true; state: EmailDomainState } | { ok: false; error: string }> {
  const name = normalizeDomain(input);
  if (!name) return { ok: false, error: "Enter a domain like yourcompany.com" };
  let state: EmailDomainState;
  if (resendLive()) {
    const created = await resend<{ id: string; status: string; records: EmailDomainRecord[] }>("/domains", { method: "POST", body: { name } });
    state = { name, resend_id: created.id, status: "pending", records: created.records, mock: false };
  } else {
    state = { name, resend_id: null, status: "pending", records: mockRecords(name), mock: true };
  }
  await patchSettings(workspaceId, { email_domain: state });
  return { ok: true, state };
}

export async function verifyEmailDomain(workspaceId: string): Promise<EmailDomainState> {
  const { settings } = await loadSettings(workspaceId);
  const state = (settings.email_domain ?? {}) as EmailDomainState;
  if (!state.name) return { status: "failed" };
  const now = new Date().toISOString();
  let next: EmailDomainState;
  if (state.resend_id && resendLive()) {
    await resend(`/domains/${encodeURIComponent(state.resend_id)}/verify`, { method: "POST" }).catch(() => null);
    const d = await resend<{ status: string; records: EmailDomainRecord[] }>(`/domains/${encodeURIComponent(state.resend_id)}`);
    next = { ...state, records: d.records, status: d.status === "verified" ? "verified" : d.status === "failed" ? "failed" : "pending", checked_at: now };
  } else {
    next = { ...state, status: "verified", records: (state.records ?? []).map((r) => ({ ...r, status: "verified" })), checked_at: now };
  }
  await patchSettings(workspaceId, { email_domain: next });
  return next;
}

export async function removeEmailDomain(workspaceId: string) {
  const { settings } = await loadSettings(workspaceId);
  const state = (settings.email_domain ?? {}) as EmailDomainState;
  if (state.resend_id && resendLive()) await resend(`/domains/${encodeURIComponent(state.resend_id)}`, { method: "DELETE" }).catch(() => null);
  await patchSettings(workspaceId, { email_domain: {} });
}
