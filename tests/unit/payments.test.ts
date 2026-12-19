import Stripe from "stripe";
import { describe, expect, it } from "vitest";
import { chargeAccount, platformFeeCents, verifyStripeEvent } from "@/lib/integrations/stripe";
import { countryFromLocale } from "@/lib/integrations/stripe-connect";
import { hasPaymentOptions, methodLabel, PaymentOptionsSchema, readPaymentOptions } from "@/lib/payment-options";
import { ManualPaymentSchema } from "@/lib/payments";

describe("Stripe Connect helpers", () => {
  it("charges a real connected account, never a demo one", () => {
    expect(chargeAccount({})).toBeUndefined();
    expect(chargeAccount({ account_id: "acct_123456", demo: true })).toBeUndefined();
    expect(chargeAccount({ account_id: "acct_123456" })).toBe("acct_123456");
  });

  it("takes the configured platform fee, rounded, and never the whole payment", () => {
    expect(platformFeeCents(10_000, undefined)).toBe(0);
    expect(platformFeeCents(10_000, "0")).toBe(0);
    expect(platformFeeCents(10_000, "abc")).toBe(0);
    expect(platformFeeCents(10_000, "1")).toBe(100);
    expect(platformFeeCents(12_345, "0.5")).toBe(62);
    expect(platformFeeCents(100, "99")).toBe(50);
    expect(platformFeeCents(1, "50")).toBe(0);
  });

  it("picks the account country from the workspace locale", () => {
    expect(countryFromLocale("en-US")).toBe("us");
    expect(countryFromLocale("en_CA")).toBe("ca");
    expect(countryFromLocale("en")).toBe("us");
    expect(countryFromLocale(null)).toBe("us");
  });

  it("accepts webhooks signed by the platform or the Connect endpoint secret", () => {
    const stripe = new Stripe("sk_test_unused");
    const payload = JSON.stringify({ id: "evt_1", object: "event", type: "checkout.session.completed", data: { object: {} } });
    const header = stripe.webhooks.generateTestHeaderString({ payload, secret: "whsec_connect" });
    expect(verifyStripeEvent(payload, header, ["whsec_platform", "whsec_connect"]).id).toBe("evt_1");
    expect(() => verifyStripeEvent(payload, header, ["whsec_platform"])).toThrow();
    expect(() => verifyStripeEvent(payload, header, [])).toThrow();
  });
});

describe("other ways to pay", () => {
  it("validates instructions and an https payment link", () => {
    const ok = PaymentOptionsSchema.safeParse({ instructions: " Checks payable to Acme Roofing ", link_url: "https://paypal.me/acme", link_label: "" });
    expect(ok.success && ok.data).toEqual({ instructions: "Checks payable to Acme Roofing", link_url: "https://paypal.me/acme", link_label: null });
    expect(PaymentOptionsSchema.safeParse({ link_url: "http://paypal.me/acme" }).success).toBe(false);
    expect(PaymentOptionsSchema.safeParse({ link_url: "javascript:alert(1)" }).success).toBe(false);
    expect(PaymentOptionsSchema.safeParse({ link_url: "paypal.me" }).success).toBe(false);
    expect(PaymentOptionsSchema.safeParse({ instructions: "x".repeat(1001) }).success).toBe(false);
  });

  it("reads only safe values from settings", () => {
    expect(readPaymentOptions(undefined)).toEqual({ instructions: null, link_url: null, link_label: null });
    expect(readPaymentOptions({ payment_options: { link_url: "javascript:x", link_label: "Pay" } })).toEqual({
      instructions: null,
      link_url: null,
      link_label: null,
    });
    const o = readPaymentOptions({ website_lead_key: "secret", payment_options: { instructions: "Zelle to pay@acme.com" } });
    expect(o).toEqual({ instructions: "Zelle to pay@acme.com", link_url: null, link_label: null });
    expect(hasPaymentOptions(o)).toBe(true);
  });
});

describe("record payment form", () => {
  const base = { invoice_id: "4c2d1e7a-3b9f-4a51-8c3e-2f6d9b1a7e40", method: "check", received_on: "2026-12-18" };

  it("parses dollars to cents and trims optional fields", () => {
    const r = ManualPaymentSchema.safeParse({ ...base, amount: "$1,250.505", reference: " 1042 ", note: "" });
    expect(r.success && r.data).toMatchObject({ amount: 125051, reference: "1042", note: null, method: "check" });
  });

  it("rejects bad amounts, methods and dates", () => {
    expect(ManualPaymentSchema.safeParse({ ...base, amount: "0" }).success).toBe(false);
    expect(ManualPaymentSchema.safeParse({ ...base, amount: "-5" }).success).toBe(false);
    expect(ManualPaymentSchema.safeParse({ ...base, amount: "abc" }).success).toBe(false);
    expect(ManualPaymentSchema.safeParse({ ...base, amount: "10", method: "bitcoin" }).success).toBe(false);
    expect(ManualPaymentSchema.safeParse({ ...base, amount: "10", received_on: "yesterday" }).success).toBe(false);
  });

  it("labels methods", () => {
    expect(methodLabel("zelle")).toBe("Zelle");
    expect(methodLabel("ach")).toBe("Bank transfer (ACH)");
    expect(methodLabel("wire")).toBe("Wire");
  });
});
