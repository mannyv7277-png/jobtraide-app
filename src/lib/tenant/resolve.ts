/**
 * Tenant resolution from the Host header (spec 2.2). Pure function so middleware and
 * tests share it. Returns a hint only: data access always uses authenticated membership.
 */
export type TenantHint = { kind: "custom_domain"; host: string } | { kind: "subdomain"; slug: string } | { kind: "none" };

export function resolveTenantHint(hostHeader: string | null | undefined, platformRootDomain: string | undefined): TenantHint {
  if (!hostHeader) return { kind: "none" };
  const host = hostHeader.toLowerCase().split(":")[0]!.trim();
  if (!host || host === "localhost" || /^\d+\.\d+\.\d+\.\d+$/.test(host)) return { kind: "none" };

  const root = platformRootDomain?.toLowerCase().replace(/^\.+/, "");
  if (root) {
    if (host === root || host === `www.${root}`) return { kind: "none" };
    if (host.endsWith(`.${root}`)) {
      const sub = host.slice(0, -(root.length + 1));
      if (/^[a-z0-9-]{3,40}$/.test(sub) && sub !== "www") return { kind: "subdomain", slug: sub };
      return { kind: "none" };
    }
  }
  // *.localhost is handy in dev: acme.localhost:3000
  if (host.endsWith(".localhost")) {
    const sub = host.slice(0, -".localhost".length);
    return /^[a-z0-9-]{3,40}$/.test(sub) ? { kind: "subdomain", slug: sub } : { kind: "none" };
  }
  // Hosting preview URLs (Cloudflare workers.dev, Vercel) are not tenant domains
  if (host.endsWith(".workers.dev") || host.endsWith(".vercel.app")) return { kind: "none" };
  return { kind: "custom_domain", host };
}

export function encodeHint(h: TenantHint): string {
  if (h.kind === "subdomain") return `slug:${h.slug}`;
  if (h.kind === "custom_domain") return `domain:${h.host}`;
  return "";
}

export function decodeHint(v: string | null | undefined): TenantHint {
  if (!v) return { kind: "none" };
  if (v.startsWith("slug:")) return { kind: "subdomain", slug: v.slice(5) };
  if (v.startsWith("domain:")) return { kind: "custom_domain", host: v.slice(7) };
  return { kind: "none" };
}
