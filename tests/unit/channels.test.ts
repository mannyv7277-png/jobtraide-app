import { describe, expect, it } from "vitest";
import { maskPhone, normalizePhone } from "@/lib/channels/phone";
import { computeTwilioSignature, validateTwilioSignature } from "@/lib/channels/twilio";
import { costUsdMicros } from "@/lib/ai/usage";
import { inServiceArea } from "@/lib/agents/tools";
import { historyToMessages, looksMoneyRelated } from "@/lib/agents/runtime";

describe("phone numbers", () => {
  it("normalizes to E.164", () => {
    expect(normalizePhone("(415) 555-0123")).toBe("+14155550123");
    expect(normalizePhone("1-415-555-0123")).toBe("+14155550123");
    expect(normalizePhone("whatsapp:+447700900123")).toBe("+447700900123");
    expect(normalizePhone("")).toBeNull();
  });
  it("masks all but the last 4 digits", () => {
    expect(maskPhone("+14155550123")).toBe("+•••••••0123");
  });
});

describe("Twilio signature", () => {
  const url = "https://app.example.com/api/webhooks/twilio/sms";
  const params = { From: "+14155550123", To: "+14155550100", Body: "Hi", MessageSid: "SM1" };
  it("accepts a valid signature regardless of param order", () => {
    const sig = computeTwilioSignature("secret", url, params);
    const reordered = { MessageSid: "SM1", Body: "Hi", To: "+14155550100", From: "+14155550123" };
    expect(validateTwilioSignature("secret", sig, url, reordered)).toBe(true);
  });
  it("rejects a wrong token, tampered body, other URL or missing header", () => {
    const sig = computeTwilioSignature("secret", url, params);
    expect(validateTwilioSignature("other", sig, url, params)).toBe(false);
    expect(validateTwilioSignature("secret", sig, url, { ...params, Body: "Hacked" })).toBe(false);
    expect(validateTwilioSignature("secret", sig, `${url}?x=1`, params)).toBe(false);
    expect(validateTwilioSignature("secret", null, url, params)).toBe(false);
  });
});

describe("AI usage cost", () => {
  it("prices tokens per model in micro-dollars", () => {
    // Opus 5.5: $4 / $20 per MTok → 4 and 20 micro-dollars per token.
    expect(costUsdMicros("claude-opus-5-5", { input_tokens: 1000, output_tokens: 100 })).toBe(6000);
    expect(costUsdMicros("claude-sonnet-5-5", { input_tokens: 1000, output_tokens: 100 })).toBe(3000);
  });
});

describe("service area", () => {
  it("prefers an allowlist, else the 3-digit ZIP neighbourhood", () => {
    expect(inServiceArea({ zip_allowlist: ["94110"] }, "94110").in_area).toBe(true);
    expect(inServiceArea({ zip_allowlist: ["94110"] }, "94112").in_area).toBe(false);
    expect(inServiceArea({ center_zip: "94110" }, "94501").in_area).toBe(false);
    expect(inServiceArea({ center_zip: "94110" }, "94112").in_area).toBe(true);
    expect(inServiceArea({}, "abc").in_area).toBe(false);
  });
});

describe("agent runtime helpers", () => {
  it("flags money talk", () => {
    expect(looksMoneyRelated("We can do 10% off")).toBe(true);
    expect(looksMoneyRelated("That would be $4,500")).toBe(true);
    expect(looksMoneyRelated("See you Tuesday at 9")).toBe(false);
  });
  it("turns thread history into alternating turns that end with the customer", () => {
    const h = (direction: "inbound" | "outbound", body: string, status = "sent", channel = "sms") =>
      ({ direction, body, status, channel, created_at: "2027-01-15T00:00:00Z", ai_generated: direction === "outbound" }) as never;
    const msgs = historyToMessages(
      [
        h("outbound", "Sorry we missed your call!"),
        h("inbound", "Hi"),
        h("inbound", "Need a deck"),
        h("outbound", "draft", "pending_approval"),
        h("inbound", "note", "sent", "internal"),
      ],
      { type: "inbound_message" },
      "Co",
    );
    expect(msgs.map((m) => m.role)).toEqual(["user", "assistant", "user"]);
    expect(msgs[2]!.content).toBe("Hi\n\nNeed a deck");
    const none = historyToMessages([h("outbound", "Hello")], { type: "follow_up" }, "Co");
    expect(none.at(-1)!.role).toBe("user");
  });
});
