import { z } from "zod";

/**
 * Other ways a contractor's clients can pay (check, Zelle, bank transfer, their own Square or PayPal
 * link). Stored in workspaces.settings.payment_options and shown on every invoice's portal page.
 * When the money arrives, staff press Record payment on the invoice.
 */
export interface PaymentOptions {
  instructions: string | null;
  link_url: string | null;
  link_label: string | null;
}

export const PaymentOptionsSchema = z.object({
  instructions: z
    .string()
    .trim()
    .max(1000, "Keep the instructions under 1,000 characters")
    .optional()
    .transform((v) => v || null),
  link_url: z
    .string()
    .trim()
    .optional()
    .transform((v, ctx) => {
      if (!v) return null;
      let url: URL;
      try {
        url = new URL(v);
      } catch {
        ctx.addIssue({ code: "custom", message: "Enter the full payment link, starting with https://" });
        return null;
      }
      if (url.protocol !== "https:") ctx.addIssue({ code: "custom", message: "The payment link must start with https://" });
      return url.toString();
    }),
  link_label: z
    .string()
    .trim()
    .max(40, "Keep the button label under 40 characters")
    .optional()
    .transform((v) => v || null),
});

export function readPaymentOptions(settings: unknown): PaymentOptions {
  const raw = ((settings ?? {}) as { payment_options?: Partial<PaymentOptions> }).payment_options ?? {};
  const link = typeof raw.link_url === "string" && raw.link_url.startsWith("https://") ? raw.link_url : null;
  return {
    instructions: typeof raw.instructions === "string" && raw.instructions.trim() ? raw.instructions : null,
    link_url: link,
    link_label: link && typeof raw.link_label === "string" && raw.link_label.trim() ? raw.link_label : null,
  };
}

export function hasPaymentOptions(o: PaymentOptions) {
  return !!(o.instructions || o.link_url);
}

/** Ways a payment can be recorded by hand. Stripe payments are recorded as "card" by the webhook. */
export const MANUAL_METHODS = [
  { key: "check", label: "Check" },
  { key: "cash", label: "Cash" },
  { key: "zelle", label: "Zelle" },
  { key: "ach", label: "Bank transfer (ACH)" },
  { key: "card", label: "Card (outside the app)" },
  { key: "other", label: "Other" },
] as const;
export type ManualMethod = (typeof MANUAL_METHODS)[number]["key"];

export function methodLabel(method: string | null | undefined): string {
  return MANUAL_METHODS.find((m) => m.key === method)?.label ?? (method ? method[0]!.toUpperCase() + method.slice(1) : "Payment");
}
