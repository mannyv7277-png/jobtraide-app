import "server-only";
import { z } from "zod";
import { resolveBranding } from "@/lib/tenant/branding";
import type { Branding } from "@/lib/tenant/types";
import { workspaceToday } from "@/lib/tenant/format";
import { term } from "@/lib/tenant/terminology";
import { readPaymentOptions } from "@/lib/payment-options";
import { db, logActivity, notify } from "@/lib/supervisor/store";

/**
 * Client portal (spec 22, Phase 4): a quote or invoice is reachable only by its unguessable
 * public token (32 hex chars). Reads use the service role and return only what the client may see;
 * the workspace row supplies the name, branding, currency, locale and timezone.
 */
export const TOKEN = /^[a-f0-9]{32}$/;

export interface PortalWorkspace {
  id: string;
  name: string;
  slug: string;
  custom_domain: string | null;
  currency: string;
  locale: string;
  timezone: string;
  branding: ReturnType<typeof resolveBranding>;
  /** The tenant's word for a quote ("Proposal", "Estimate", …). */
  quoteWord: string;
}

const WS_COLS = "id, name, slug, custom_domain, currency, locale, timezone, branding, terminology, suspended_at";

function toPortalWs(w: Record<string, unknown>): PortalWorkspace {
  return {
    id: w.id as string,
    name: w.name as string,
    slug: w.slug as string,
    custom_domain: (w.custom_domain as string | null) ?? null,
    currency: w.currency as string,
    locale: w.locale as string,
    timezone: w.timezone as string,
    branding: resolveBranding({ app_name: w.name as string, ...((w.branding ?? {}) as Branding) }),
    quoteWord: term((w.terminology ?? {}) as Record<string, string>, "quote"),
  };
}

export interface LineItem {
  description: string;
  qty?: number;
  unit?: string;
  unit_price_cents?: number;
  total_cents: number;
}

export async function loadPortalQuote(token: string) {
  if (!TOKEN.test(token)) return null;
  const { data } = await db()
    .from("quotes")
    .select(
      `id, number, status, subtotal_cents, discount_cents, tax_cents, total_cents, line_items, valid_until, sent_at, viewed_at, decided_at, accepted_name, decline_reason, contact_id,
       contacts(full_name, address_line1, city), workspaces!inner(${WS_COLS})`,
    )
    .eq("public_token", token)
    .maybeSingle();
  if (!data) return null;
  const w = data.workspaces as unknown as Record<string, unknown>;
  if (w.suspended_at) return null;
  // Drafts and quotes still in internal review are never shown.
  if (data.status === "draft" || data.status === "in_review") return null;
  const ws = toPortalWs(w);
  const today = workspaceToday(ws.timezone);
  const expired = data.status === "expired" || (!!data.valid_until && data.valid_until < today && (data.status === "sent" || data.status === "viewed"));
  return {
    ws,
    quote: {
      ...data,
      line_items: (Array.isArray(data.line_items) ? data.line_items : []) as unknown as LineItem[],
      contact: data.contacts as unknown as { full_name: string; address_line1: string | null; city: string | null } | null,
      expired,
      decidable: !expired && (data.status === "sent" || data.status === "viewed"),
    },
  };
}

/** First open marks the quote viewed (sent → viewed) and tells the team. */
export async function markQuoteViewed(q: { id: string; status: string; viewed_at: string | null; number: string }, ws: PortalWorkspace) {
  if (q.viewed_at) return;
  const now = new Date().toISOString();
  const patch: { viewed_at: string; status?: "viewed" } = { viewed_at: now };
  if (q.status === "sent") patch.status = "viewed";
  const { data } = await db().from("quotes").update(patch).eq("id", q.id).is("viewed_at", null).select("id");
  if (!data?.length) return;
  await logActivity({ workspaceId: ws.id, actorType: "contact", action: "quote.viewed", entityType: "quote", entityId: q.id, summary: `${ws.quoteWord} ${q.number} was opened by the client` });
}

export const DecisionSchema = z.discriminatedUnion("decision", [
  z.object({ decision: z.literal("accept"), name: z.string().trim().min(2, "Type your full name to accept").max(120) }),
  z.object({ decision: z.literal("decline"), reason: z.string().trim().max(1000).optional().default("") }),
]);

export async function decidePortalQuote(token: string, input: z.infer<typeof DecisionSchema>): Promise<{ ok: true; status: string } | { ok: false; error: string }> {
  const loaded = await loadPortalQuote(token);
  if (!loaded) return { ok: false, error: "This quote link isn't valid." };
  const { ws, quote } = loaded;
  const word = ws.quoteWord.toLowerCase();
  if (!quote.decidable) return { ok: false, error: quote.expired ? `This ${word} has expired. Contact us for an updated ${word}.` : `This ${word} has already been answered.` };
  const now = new Date().toISOString();
  const status = input.decision === "accept" ? ("accepted" as const) : ("declined" as const);
  const { data } = await db()
    .from("quotes")
    .update({
      status,
      decided_at: now,
      viewed_at: quote.viewed_at ?? now,
      accepted_name: input.decision === "accept" ? input.name : null,
      decline_reason: input.decision === "decline" ? input.reason || null : null,
    })
    .eq("id", quote.id)
    .in("status", ["sent", "viewed"])
    .select("id");
  if (!data?.length) return { ok: false, error: `This ${word} has already been answered.` };

  const who = quote.contact?.full_name ?? "The client";
  const summary =
    input.decision === "accept"
      ? `${who} accepted ${word} ${quote.number} (signed "${input.name}")`
      : `${who} declined ${word} ${quote.number}${input.decision === "decline" && input.reason ? `: ${input.reason}` : ""}`;
  await logActivity({ workspaceId: ws.id, actorType: "contact", action: `quote.${status}`, entityType: "quote", entityId: quote.id, summary });
  await notify(
    ws.id,
    input.decision === "accept" ? `${ws.quoteWord} ${quote.number} accepted` : `${ws.quoteWord} ${quote.number} declined`,
    input.decision === "accept" ? `${summary}. Record the win to schedule the job.` : summary,
    quote.contact_id ? `/clients/${quote.contact_id}` : "/overview",
  );
  return { ok: true, status };
}

export async function loadPortalInvoice(token: string) {
  if (!TOKEN.test(token)) return null;
  const { data } = await db()
    .from("invoices")
    .select(
      `id, number, stage_label, status, amount_cents, late_fee_cents, paid_cents, due_on, paid_at, public_token, contact_id,
       contacts(full_name, email), jobs(title), workspaces!inner(${WS_COLS}, integrations, settings)`,
    )
    .eq("public_token", token)
    .maybeSingle();
  if (!data) return null;
  const w = data.workspaces as unknown as Record<string, unknown>;
  if (w.suspended_at || data.status === "draft" || data.status === "void") return null;
  // Only what the portal needs leaves the workspace row: the Stripe connection and the payment
  // options. The rest of integrations and settings holds tokens and keys the client must not see.
  const row: Partial<typeof data> = { ...data };
  delete row.workspaces;
  delete row.contacts;
  delete row.jobs;
  return {
    ws: toPortalWs(w),
    integrations: { stripe: ((w.integrations ?? {}) as Record<string, unknown>).stripe } as Record<string, unknown>,
    paymentOptions: readPaymentOptions(w.settings),
    invoice: {
      ...(row as Omit<typeof data, "workspaces" | "contacts" | "jobs">),
      contact: data.contacts as unknown as { full_name: string; email: string | null } | null,
      job: data.jobs as unknown as { title: string } | null,
      balance_cents: Math.max(0, data.amount_cents + (data.late_fee_cents ?? 0) - data.paid_cents),
    },
  };
}
