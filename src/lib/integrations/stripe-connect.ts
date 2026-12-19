import "server-only";
import { randomBytes } from "node:crypto";
import { db } from "@/lib/supervisor/store";
import { stripe, stripeConfig, type StripeConfig } from "./stripe";

/**
 * Stripe Connect for contractors (SaaS pattern, Accounts v2): each workspace gets its own connected
 * account with the full Stripe Dashboard, Stripe collects its fees from the contractor and carries
 * negative-balance risk, and invoices are paid with direct charges on that account. The contractor
 * finishes Stripe-hosted onboarding (business details, ID, bank account) through an Account Link.
 */

type CardStatus = NonNullable<StripeConfig["card_payments_status"]>;

async function saveStripeConfig(workspaceId: string, patch: Partial<StripeConfig> | null) {
  const { data } = await db().from("workspaces").select("integrations").eq("id", workspaceId).single();
  const integrations = (data?.integrations ?? {}) as Record<string, unknown>;
  const next = patch === null ? null : { ...stripeConfig({ integrations }), ...patch };
  const rest = { ...integrations };
  delete rest.stripe;
  await db()
    .from("workspaces")
    .update({ integrations: (next ? { ...rest, stripe: next } : rest) as never })
    .eq("id", workspaceId);
  return next;
}

/** Country for a new account from the workspace locale ("en-US" → "us"); defaults to the US. */
export function countryFromLocale(locale: string | null | undefined): string {
  const region = (locale ?? "").split(/[-_]/)[1];
  return region && /^[A-Za-z]{2}$/.test(region) ? region.toLowerCase() : "us";
}

/** Create the workspace's connected account (once) and return its id. */
export async function ensureConnectedAccount(workspaceId: string, contactEmail: string | null | undefined): Promise<string> {
  const s = stripe();
  if (!s) throw new Error("Stripe is not configured");
  const { data: ws } = await db().from("workspaces").select("id, name, currency, locale, integrations").eq("id", workspaceId).single();
  if (!ws) throw new Error("Workspace not found");
  const cfg = stripeConfig({ integrations: (ws.integrations ?? {}) as Record<string, unknown> });
  if (cfg.account_id && !cfg.demo) return cfg.account_id;

  const account = await s.v2.core.accounts.create({
    display_name: ws.name,
    ...(contactEmail ? { contact_email: contactEmail } : {}),
    dashboard: "full",
    identity: { country: countryFromLocale(ws.locale) },
    configuration: {
      merchant: { capabilities: { card_payments: { requested: true }, ach_debit_payments: { requested: true } } },
    },
    defaults: {
      currency: ws.currency.toLowerCase(),
      responsibilities: { fees_collector: "stripe", losses_collector: "stripe" },
    },
    metadata: { workspace_id: ws.id },
    include: ["configuration.merchant"],
  });
  await saveStripeConfig(workspaceId, {
    account_id: account.id,
    demo: false,
    card_payments_status: statusOf(account),
    status_checked_at: new Date().toISOString(),
  });
  return account.id;
}

function statusOf(account: unknown): CardStatus | null {
  const a = account as { configuration?: { merchant?: { capabilities?: { card_payments?: { status?: CardStatus } } } } };
  return a.configuration?.merchant?.capabilities?.card_payments?.status ?? null;
}

/** A fresh Stripe-hosted onboarding link for the account (links are single use and expire). */
export async function onboardingLink(accountId: string, baseUrl: string): Promise<string> {
  const s = stripe();
  if (!s) throw new Error("Stripe is not configured");
  const link = await s.v2.core.accountLinks.create({
    account: accountId,
    use_case: {
      type: "account_onboarding",
      account_onboarding: {
        refresh_url: `${baseUrl}/api/integrations/stripe/start`,
        return_url: `${baseUrl}/api/integrations/stripe/return`,
      },
    },
  });
  return link.url;
}

/** Read the account's card_payments status from Stripe and store it. Returns the status. */
export async function refreshConnectStatus(workspaceId: string): Promise<CardStatus | null> {
  const s = stripe();
  const { data: ws } = await db().from("workspaces").select("integrations").eq("id", workspaceId).single();
  const cfg = stripeConfig({ integrations: (ws?.integrations ?? {}) as Record<string, unknown> });
  if (!cfg.account_id || cfg.demo) return cfg.card_payments_status ?? null;
  if (!s) return cfg.card_payments_status ?? null;
  const account = await s.v2.core.accounts.retrieve(cfg.account_id, { include: ["configuration.merchant"] });
  const status = statusOf(account);
  await saveStripeConfig(workspaceId, { card_payments_status: status, status_checked_at: new Date().toISOString() });
  return status;
}

/**
 * Whether a real Checkout can run for this workspace now. A workspace with no connected account is
 * paid into the platform account (true). A connected account must have card_payments active;
 * an unknown or not-yet-active status is re-checked with Stripe first.
 */
export async function canChargeConnected(workspaceId: string, cfg: StripeConfig): Promise<boolean> {
  if (!cfg.account_id || cfg.demo) return true;
  if (cfg.card_payments_status === "active") return true;
  try {
    return (await refreshConnectStatus(workspaceId)) === "active";
  } catch (e) {
    console.error("[stripe] connect status check failed", e);
    // A pasted account id from before status tracking: let Stripe decide at checkout.
    return cfg.card_payments_status == null;
  }
}

/** Mock mode: mark the workspace connected with a demo account so the flow can be shown. */
export async function connectStripeDemo(workspaceId: string) {
  return saveStripeConfig(workspaceId, {
    account_id: `acct_demo${randomBytes(6).toString("hex")}`,
    demo: true,
    card_payments_status: "active",
    status_checked_at: new Date().toISOString(),
  });
}

/** Forget the connected account. Payments go to the platform account until another is connected. */
export async function disconnectStripe(workspaceId: string) {
  await saveStripeConfig(workspaceId, null);
}
