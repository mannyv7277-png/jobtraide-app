import { describe, expect, it } from "vitest";
import { AGENT_DEFAULTS } from "@/config/agents";
import { AUTOMATIONS } from "@/config/automations";
import { TRADE_PRESET_LIST, TRADE_PRESETS, getTradePreset } from "@/config/trade-presets";
import { buildProvisioningCatalog } from "@/lib/provisioning";

describe("trade presets", () => {
  it("ships all 10 presets with the required shape", () => {
    expect(TRADE_PRESET_LIST).toHaveLength(10);
    for (const p of TRADE_PRESET_LIST) {
      expect(p.divisions.length).toBeGreaterThanOrEqual(5);
      expect(new Set(p.divisions.map((d) => d.key)).size).toBe(p.divisions.length);
      for (const k of ["site_visit", "job", "field_team", "quote", "customer"] as const) expect(p.terminology[k]).toBeTruthy();
      // common questions are always included
      expect(p.qualification_questions.map((q) => q.key)).toEqual(expect.arrayContaining(["name", "zip", "contact_channel", "timeline", "photos"]));
      for (const key of p.default_automations_on) expect(AUTOMATIONS.some((a) => a.key === key)).toBe(true);
    }
  });
  it("matches the spec's terminology catalog", () => {
    expect(TRADE_PRESETS.roofing.terminology.site_visit).toBe("Roof inspection");
    expect(TRADE_PRESETS.cleaning_home_services.terminology.field_team).toBe("Cleaners");
    expect(TRADE_PRESETS.flooring.terminology.site_visit).toBe("In-home measure");
  });
  it("falls back to a custom preset", () => {
    expect(getTradePreset("nope").key).toBe("custom");
  });
});

describe("18 automations catalog", () => {
  it("has the right counts per category", () => {
    expect(AUTOMATIONS).toHaveLength(18);
    const counts = AUTOMATIONS.reduce<Record<string, number>>((acc, a) => ({ ...acc, [a.category]: (acc[a.category] ?? 0) + 1 }), {});
    expect(counts).toEqual({ leads: 4, nurture_sequences: 4, jobs_site: 4, money: 4, reviews: 2 });
  });
});

describe("buildProvisioningCatalog", () => {
  it("provisions stages, 8 agents + supervisor, 6 rules and 18 automations", () => {
    const c = buildProvisioningCatalog("roofing", { ownerDisplayName: "Jordan" });
    expect(c.stages).toHaveLength(12);
    expect(c.stages[0]).toMatchObject({ key: "new_enquiry", label: "New inquiry" });
    expect(c.stages.find((s) => s.key === "site_visit_booked")?.label).toBe("Roof inspection booked");
    expect(c.stages.filter((s) => s.is_won).map((s) => s.key)).toEqual(["won"]);
    expect(c.stages.filter((s) => s.is_lost).map((s) => s.key)).toEqual(["lost"]);
    expect(c.agents).toHaveLength(AGENT_DEFAULTS.length + 1);
    expect(c.rules).toHaveLength(6);
    expect(c.rules.find((r) => r.key === "price_talk_handoff")?.label).toBe("Send price talk to Jordan");
    expect(c.rules.find((r) => r.key === "book_without_asking")?.label).toBe("Book roof inspections without asking");
    expect(c.automations).toHaveLength(18);
    expect(c.automations.find((a) => a.key === "survey_reminders")?.name).toBe("Roof inspection reminders + no-show rebook");
  });
  it("turns the weather automation on only for weather-sensitive presets", () => {
    const on = (k: string) => buildProvisioningCatalog(k).automations.find((a) => a.key === "weather_reschedule")!.enabled;
    expect(on("roofing")).toBe(true);
    expect(on("landscaping")).toBe(true);
    expect(on("plumbing")).toBe(false);
    expect(on("flooring")).toBe(false);
  });
  it("defaults the non-default automations off", () => {
    const c = buildProvisioningCatalog("general_contracting");
    for (const key of ["lost_quote_winback", "payment_received_receipt", "review_reply_drafts"]) {
      expect(c.automations.find((a) => a.key === key)?.enabled).toBe(false);
    }
  });
  it("respects wizard overrides", () => {
    const c = buildProvisioningCatalog("hvac", { enabledAgents: ["lead_responder"], enabledAutomations: ["review_reply_drafts"], tone: "professional" });
    expect(c.agents.filter((a) => a.enabled && a.key !== "supervisor").map((a) => a.key)).toEqual(["lead_responder"]);
    expect(c.automations.filter((a) => a.enabled).map((a) => a.key)).toEqual(["review_reply_drafts"]);
    expect(new Set(c.agents.filter((a) => a.key !== "supervisor").map((a) => a.tone))).toEqual(new Set(["professional"]));
  });
});
