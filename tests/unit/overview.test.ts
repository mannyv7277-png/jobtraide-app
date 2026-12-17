import { describe, expect, it } from "vitest";
import { buildMonthSeries, parseRange } from "@/lib/metrics/overview";

describe("overview month series", () => {
  it("zero-fills the last N months in workspace time, oldest first", () => {
    const now = new Date("2026-12-17T20:00:00Z");
    const s = buildMonthSeries(
      [
        { month: "2026-12-01", value_cents: 500, wins_count: 1 },
        { month: "2026-12-01", value_cents: 250, wins_count: 1 }, // second division, same month
        { month: "2026-10-01", value_cents: 100, wins_count: 1 },
        { month: "2025-01-01", value_cents: 999, wins_count: 1 }, // out of range
      ],
      3,
      "America/Los_Angeles",
      now,
    );
    expect(s.map((p) => p.key)).toEqual(["2026-10", "2026-11", "2026-12"]);
    expect(s.map((p) => p.value_cents)).toEqual([100, 0, 750]);
    expect(s[2]!.wins).toBe(2);
    expect(s[2]!.label).toBe("Dec");
  });
  it("uses the workspace timezone for the current month", () => {
    const now = new Date("2027-01-01T05:00:00Z"); // still Dec 31 in LA
    expect(buildMonthSeries([], 1, "America/Los_Angeles", now)[0]!.key).toBe("2026-12");
    expect(buildMonthSeries([], 1, "UTC", now)[0]!.key).toBe("2027-01");
  });
  it("parses the range param", () => {
    expect(parseRange("3")).toBe(3);
    expect(parseRange("12")).toBe(12);
    expect(parseRange("7")).toBe(6);
    expect(parseRange(undefined)).toBe(6);
  });
});
