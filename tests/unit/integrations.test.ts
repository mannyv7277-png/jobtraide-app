import { createHmac, randomBytes } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret } from "@/lib/integrations/crypto";
import { computeVariance, parseQuoteText } from "@/lib/integrations/supplier-parse";
import { evaluateWeatherRules } from "@/lib/integrations/weather-rules";
import { googleColumnsToLead, metaFieldsToLead, verifyMetaSignature } from "@/lib/inbound/lead-sources";

describe("supplier quote parsing", () => {
  const text = `Hi, pricing for the Hillside deck:
- 12 x 2x6x12 SPF @ $8.45 ea
40 x Joist hangers @ 1.85
Decking boards | 60 | ea | 12.50
Subtotal: $900
Total: $1,075.40`;
  it("reads line items and the total", () => {
    const q = parseQuoteText(text);
    expect(q.items).toHaveLength(3);
    expect(q.items[0]).toMatchObject({ qty: 12, description: "2x6x12 SPF", unit_price_cents: 845 });
    expect(q.items[2]).toMatchObject({ qty: 60, unit: "ea", unit_price_cents: 1250 });
    expect(q.total_cents).toBe(107_540);
  });
  it("flags over 5% vs budget", () => {
    const q = parseQuoteText(text);
    expect(computeVariance({ quote: q, budgetCents: 100_000, previousItems: [] })).toEqual({ variance_pct: 7.54, basis: "budget", flagged: true });
    expect(computeVariance({ quote: q, budgetCents: 104_000, previousItems: [] }).flagged).toBe(false);
  });
  it("prefers the supplier's previous prices when items match", () => {
    const q = parseQuoteText(text);
    const v = computeVariance({ quote: q, budgetCents: 999_999, previousItems: [{ description: "Joist Hangers", qty: 1, unit: null, unit_price_cents: 175 }] });
    expect(v.basis).toBe("previous_price");
    expect(v.variance_pct).toBe(5.71);
    expect(v.flagged).toBe(true);
  });
  it("returns no variance without a basis", () => {
    expect(computeVariance({ quote: { items: [], total_cents: 500 }, budgetCents: null, previousItems: [] })).toEqual({
      variance_pct: null,
      basis: null,
      flagged: false,
    });
  });
});

describe("weather rules", () => {
  const day = { date: "2026-12-18", rain_probability_pct: 85, wind_mph: 10, temp_min_f: 50, temp_max_f: 60, humidity_pct: 70, summary: "Rain" };
  it("trips on rain chance", () => {
    const r = evaluateWeatherRules({ rain_probability_pct: 60 }, day);
    expect(r.risky).toBe(true);
    expect(r.reasons.length).toBe(1);
  });
  it("trips on heat and passes a clear day", () => {
    expect(evaluateWeatherRules({ temp_max_f: 100 }, { ...day, rain_probability_pct: 0, temp_max_f: 106 }).risky).toBe(true);
    expect(evaluateWeatherRules({ rain_probability_pct: 60, temp_max_f: 100 }, { ...day, rain_probability_pct: 10 }).risky).toBe(false);
    expect(evaluateWeatherRules(null, day).risky).toBe(false);
  });
});

describe("lead webhooks", () => {
  it("verifies Meta signatures", () => {
    const body = JSON.stringify({ entry: [] });
    const sig = `sha256=${createHmac("sha256", "s3cret").update(body).digest("hex")}`;
    expect(verifyMetaSignature(body, sig, "s3cret")).toBe(true);
    expect(verifyMetaSignature(body, sig, "other")).toBe(false);
    expect(verifyMetaSignature(body, null, "s3cret")).toBe(false);
    expect(verifyMetaSignature(body, "sha256=abc", "s3cret")).toBe(false);
  });
  it("maps Meta field_data and Google columns", () => {
    expect(
      metaFieldsToLead(
        [
          { name: "full_name", values: ["Ana Diaz"] },
          { name: "phone_number", values: ["+15551234567"] },
          { name: "zip_code", values: ["94110"] },
        ],
        "L1",
      ),
    ).toMatchObject({ name: "Ana Diaz", phone: "+15551234567", zip: "94110", external_id: "L1", sms_consent: false });
    expect(
      googleColumnsToLead([
        { column_id: "FIRST_NAME", string_value: "Bo" },
        { column_id: "LAST_NAME", string_value: "Lee" },
        { column_id: "EMAIL", string_value: "bo@example.com" },
        { column_id: "POSTAL_CODE", string_value: "85001" },
      ]),
    ).toMatchObject({ name: "Bo Lee", email: "bo@example.com", zip: "85001" });
  });
});

describe("tenant secret encryption", () => {
  beforeAll(() => {
    process.env.APP_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  });
  it("round-trips and detects tampering", () => {
    const enc = encryptSecret("1//refresh-token");
    expect(enc.startsWith("v1.")).toBe(true);
    expect(enc).not.toContain("refresh");
    expect(decryptSecret(enc)).toBe("1//refresh-token");
    const parts = enc.split(".");
    parts[3] = Buffer.from("tampered").toString("base64url");
    expect(() => decryptSecret(parts.join("."))).toThrow();
  });
});
