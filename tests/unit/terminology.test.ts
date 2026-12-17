import { describe, expect, it } from "vitest";
import { DEFAULT_TERMINOLOGY, renderTemplate, term } from "@/lib/tenant/terminology";

describe("terminology", () => {
  const roofing = { site_visit: "Roof inspection", job: "Job", field_team: "Crews", quote: "Estimate", customer: "Customer" };

  it("falls back to defaults for missing or blank terms", () => {
    expect(term({}, "site_visit")).toBe(DEFAULT_TERMINOLOGY.site_visit);
    expect(term({ quote: "  " }, "quote")).toBe("Quote");
    expect(term(null, "field_team")).toBe("Field team");
  });

  it("renders templates with tenant terms, lower-casing mid-sentence", () => {
    expect(renderTemplate("{site_visit} reminders + no-show rebook", roofing)).toBe("Roof inspection reminders + no-show rebook");
    expect(renderTemplate("Book {site_visit}s without asking", roofing)).toBe("Book roof inspections without asking");
    expect(renderTemplate("Chases unsigned {quote}s", roofing)).toBe("Chases unsigned estimates");
  });

  it("supports extra vars and leaves unknown placeholders alone", () => {
    expect(renderTemplate("Send price talk to {owner}", roofing, { owner: "Jordan" })).toBe("Send price talk to Jordan");
    expect(renderTemplate("Hello {unknown}", roofing)).toBe("Hello {unknown}");
  });
});
