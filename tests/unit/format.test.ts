import { describe, expect, it } from "vitest";
import { formatDate, formatMoney, formatMoneyCompact, formatSeconds, greetingFor, percentChange, relativeTime, workspaceToday } from "@/lib/tenant/format";

const usd = { currency: "USD", locale: "en-US", timezone: "America/Los_Angeles" };

describe("money formatting", () => {
  it("formats cents as whole currency", () => {
    expect(formatMoney(1_420_000, usd)).toBe("$14,200");
    expect(formatMoney(0, usd)).toBe("$0");
    expect(formatMoney(null, usd)).toBe("$0");
  });
  it("formats compact values", () => {
    expect(formatMoneyCompact(30_200_000, usd)).toBe("$302K");
    expect(formatMoneyCompact(140_000_000, usd)).toBe("$1.4M");
  });
  it("respects workspace currency and locale", () => {
    expect(formatMoney(1_000_000, { currency: "EUR", locale: "de-DE", timezone: "Europe/Berlin" })).toMatch(/10\.000\s?€/);
  });
});

describe("dates and time", () => {
  it("greets by workspace-local hour", () => {
    const t = new Date("2026-12-17T19:30:00Z"); // 11:30 LA, 14:30 NY, 19:30 UTC
    expect(greetingFor(t, "America/Los_Angeles")).toBe("morning");
    expect(greetingFor(t, "America/New_York")).toBe("afternoon");
    expect(greetingFor(t, "UTC")).toBe("evening");
  });
  it("computes today in the workspace timezone", () => {
    const t = new Date("2026-12-18T03:00:00Z");
    expect(workspaceToday("America/Los_Angeles", t)).toBe("2026-12-17");
    expect(workspaceToday("UTC", t)).toBe("2026-12-18");
  });
  it("does not shift plain calendar dates across zones", () => {
    expect(formatDate("2026-03-01", { ...usd, timezone: "Pacific/Honolulu" })).toBe("Mar 1, 2026");
  });
  it("relative time", () => {
    const now = new Date("2026-12-17T12:00:00Z");
    expect(relativeTime(new Date(now.getTime() - 20_000), now)).toBe("Just now");
    expect(relativeTime(new Date(now.getTime() - 18 * 60_000), now)).toBe("18m ago");
    expect(relativeTime(new Date(now.getTime() - 3 * 3600_000), now)).toBe("3h ago");
  });
  it("misc helpers", () => {
    expect(percentChange(46, 38)).toBe(21);
    expect(percentChange(5, 0)).toBeNull();
    expect(formatSeconds(9)).toBe("9s");
    expect(formatSeconds(125)).toBe("2m 5s");
  });
});
