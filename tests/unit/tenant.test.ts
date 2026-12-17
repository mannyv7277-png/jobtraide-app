import { describe, expect, it } from "vitest";
import { brandingToCssVars, DEFAULT_COLORS, initials, resolveBranding } from "@/lib/tenant/branding";
import { decodeHint, encodeHint, resolveTenantHint } from "@/lib/tenant/resolve";

describe("tenant resolution", () => {
  const root = "crm.mvpwebsites.com";
  it("resolves subdomains of the platform root", () => {
    expect(resolveTenantHint("acme.crm.mvpwebsites.com", root)).toEqual({ kind: "subdomain", slug: "acme" });
    expect(resolveTenantHint("ACME.crm.mvpwebsites.com:443", root)).toEqual({ kind: "subdomain", slug: "acme" });
  });
  it("treats other hosts as custom domains", () => {
    expect(resolveTenantHint("crm.acmeroofing.com", root)).toEqual({ kind: "custom_domain", host: "crm.acmeroofing.com" });
  });
  it("returns none for the root, localhost, IPs and Vercel previews", () => {
    for (const h of [root, `www.${root}`, "localhost:3000", "127.0.0.1:3000", "jobtraide-git-x.vercel.app", "jobtraide.someone.workers.dev", null]) {
      expect(resolveTenantHint(h, root)).toEqual({ kind: "none" });
    }
  });
  it("supports *.localhost in dev", () => {
    expect(resolveTenantHint("summit-ridge.localhost:3000", undefined)).toEqual({ kind: "subdomain", slug: "summit-ridge" });
  });
  it("round-trips the header hint", () => {
    const h = { kind: "subdomain" as const, slug: "desert-bloom" };
    expect(decodeHint(encodeHint(h))).toEqual(h);
    expect(decodeHint("")).toEqual({ kind: "none" });
  });
});

describe("branding", () => {
  it("merges tenant colors over defaults", () => {
    const vars = brandingToCssVars({ colors: { primary: "#C2621B" } }) as Record<string, string>;
    expect(vars["--brand-primary"]).toBe("#C2621B");
    expect(vars["--brand-sidebar-from"]).toBe(DEFAULT_COLORS.sidebar_from);
  });
  it("drops unsafe CSS values", () => {
    const r = resolveBranding({ colors: { primary: "red; background: url(x)" }, radius: "999px; x" });
    expect(r.colors.primary).toBe(DEFAULT_COLORS.primary);
    expect(r.radius).toBe("16px");
  });
  it("makes initials for logo-less tenants", () => {
    expect(initials("Summit Ridge Builders")).toBe("SR");
    expect(initials("")).toBe("?");
  });
});
