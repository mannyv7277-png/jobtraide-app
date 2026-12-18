import { describe, expect, it } from "vitest";
import { normalizeDomain } from "@/lib/domains";
import { balanceCents, invoicePortalUrl, workspaceBaseUrl } from "@/lib/integrations/stripe";
import { DecisionSchema, TOKEN } from "@/lib/portal";
import { monthRange, reportToCsv, shiftMonth, type MonthlyReport } from "@/lib/reports";

describe("domains", () => {
  it("normalizes and validates hostnames", () => {
    expect(normalizeDomain(" https://CRM.Acme-Roofing.com/login ")).toBe("crm.acme-roofing.com");
    expect(normalizeDomain("acme.com.")).toBe("acme.com");
    expect(normalizeDomain("localhost")).toBeNull();
    expect(normalizeDomain("bad_domain.com")).toBeNull();
    expect(normalizeDomain("-x.com")).toBeNull();
    expect(normalizeDomain("a b.com")).toBeNull();
  });
});

describe("payment links", () => {
  it("prefer the tenant's custom domain", () => {
    expect(workspaceBaseUrl({ slug: "acme", custom_domain: "crm.acme.com" })).toBe("https://crm.acme.com");
    expect(invoicePortalUrl({ slug: "acme", custom_domain: "crm.acme.com" }, "a".repeat(32))).toBe(`https://crm.acme.com/portal/invoice/${"a".repeat(32)}`);
  });
  it("balance includes late fees and never goes negative", () => {
    expect(balanceCents({ amount_cents: 10_000, late_fee_cents: 500, paid_cents: 4_000 })).toBe(6_500);
    expect(balanceCents({ amount_cents: 10_000, late_fee_cents: null, paid_cents: 12_000 })).toBe(0);
  });
});

describe("portal input", () => {
  it("accepts only 32-hex tokens", () => {
    expect(TOKEN.test("0123456789abcdef0123456789abcdef")).toBe(true);
    expect(TOKEN.test("../../etc/passwd")).toBe(false);
    expect(TOKEN.test("0123456789ABCDEF0123456789ABCDEF")).toBe(false);
  });
  it("needs a typed name to accept", () => {
    expect(DecisionSchema.safeParse({ decision: "accept", name: " " }).success).toBe(false);
    expect(DecisionSchema.safeParse({ decision: "accept", name: "Pat Lee" }).success).toBe(true);
    expect(DecisionSchema.safeParse({ decision: "decline" }).success).toBe(true);
    expect(DecisionSchema.safeParse({ decision: "maybe" }).success).toBe(false);
  });
});

describe("reports", () => {
  it("month ranges follow the workspace timezone", () => {
    const r = monthRange("2026-03", "America/Los_Angeles");
    expect(r.from).toBe("2026-03-01T08:00:00.000Z"); // PST
    expect(r.to).toBe("2026-04-01T07:00:00.000Z"); // PDT after the DST change
    expect(r.fromDate).toBe("2026-03-01");
    expect(r.toDate).toBe("2026-04-01");
    expect(monthRange("2026-12", "UTC").to).toBe("2027-01-01T00:00:00.000Z");
    expect(() => monthRange("2026-13", "UTC")).toThrow();
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
  });

  it("CSV escapes quotes, commas and spreadsheet formulas", () => {
    const rep: MonthlyReport = {
      month: "2026-03",
      label: "March 2026",
      range: { from: "", to: "" },
      leads: { total: 1, bySource: [{ source: "=HYPERLINK(\"x\")", count: 1 }] },
      siteVisits: { leads: 1, converted: 0, rate: 0 },
      quotes: { sent: 0, accepted: 0, declined: 0, expired: 0, winRate: null, acceptedValueCents: 0 },
      revenue: { totalCents: 123_456, wins: 1, byDivision: [{ key: "a", label: "Decks, fences", cents: 123_456, wins: 1 }] },
      payments: { receivedCents: 0, count: 0 },
      automations: { runs: 0, minutesSaved: 0, byAutomation: [] },
      ai: { costMicros: 1_500_000, inputTokens: 10, outputTokens: 5, calls: 1, byAgent: [] },
    };
    const csv = reportToCsv(rep, "USD", { site_visit: "Site visit", quote: "Quote" });
    expect(csv).toContain(`leads_by_source,"'=HYPERLINK(""x"")",1,`);
    expect(csv).toContain(`revenue_by_division,"Decks, fences",1234.56,1 wins`);
    expect(csv).toContain("ai_usage,cost_usd,1.5000,1 calls");
    expect(csv).toContain("conversion_to_site_visit,converted,0,0%");
  });
});
