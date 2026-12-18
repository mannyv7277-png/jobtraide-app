import "server-only";
import { formatInTimeZone } from "date-fns-tz";
import { db, type FullWorkspace } from "@/lib/supervisor/store";
import { invoicePortalUrl, quotePortalUrl } from "@/lib/integrations/stripe";
import { formatMoney } from "@/lib/tenant/format";
import { term } from "@/lib/tenant/terminology";
import type { Ctx } from "./render";

/** Ids a run can carry. Trigger payloads use these names; nodes add to them (e.g. appointmentId). */
export const ID_KEYS = [
  "contactId",
  "enquiryId",
  "threadId",
  "quoteId",
  "invoiceId",
  "jobId",
  "appointmentId",
  "subcontractorId",
  "supplierQuoteId",
  "reviewId",
  "jobUpdateId",
  "callLogId",
] as const;
export type RunIds = Partial<Record<(typeof ID_KEYS)[number], string>>;

export function idsFrom(payload: Record<string, unknown>): RunIds {
  const ids: RunIds = {};
  for (const k of ID_KEYS) if (typeof payload[k] === "string" && payload[k]) ids[k] = payload[k] as string;
  return ids;
}

export const DEFAULT_TEXT_BACK = "Sorry we missed your call! This is {company}. How can we help with your project?";
export { DEFAULT_BUDGET_THRESHOLD_CENTS } from "./constants";
import { DEFAULT_BUDGET_THRESHOLD_CENTS } from "./constants";

const SENT = ["sent", "delivered", "read"] as const;

/**
 * Everything a node can read ({{contact.first_name}}, enquiry.budget_cents, …), loaded fresh from
 * the database so conditions see the current state (a quote signed during a wait, a reply, …).
 */
export async function buildContext(
  ws: FullWorkspace,
  ids: RunIds,
  run: { startedAt: string; trigger: Record<string, unknown>; nodes: Record<string, unknown>; sample?: Record<string, unknown> },
): Promise<Ctx> {
  const fmt = { currency: ws.currency, locale: ws.locale, timezone: ws.timezone };
  const money = (c: number | null | undefined) => (c == null ? "" : formatMoney(c, fmt));
  const payLink = (inv: { payment_link_url: string | null; public_token: string | null }) =>
    inv.payment_link_url ?? (inv.public_token ? invoicePortalUrl(ws, inv.public_token) : "");
  const s = (ws.settings ?? {}) as Record<string, unknown>;
  const q = db();

  const [contact, enquiry, quote, invoice, job, appointment, sub, sq, review, jobUpdate] = await Promise.all([
    ids.contactId
      ? q
          .from("contacts")
          .select("*")
          .eq("workspace_id", ws.id)
          .eq("id", ids.contactId)
          .maybeSingle()
          .then((r) => r.data)
      : null,
    ids.enquiryId
      ? q
          .from("enquiries")
          .select("*, pipeline_stages(key, label)")
          .eq("workspace_id", ws.id)
          .eq("id", ids.enquiryId)
          .maybeSingle()
          .then((r) => r.data)
      : null,
    ids.quoteId
      ? q
          .from("quotes")
          .select("*")
          .eq("workspace_id", ws.id)
          .eq("id", ids.quoteId)
          .maybeSingle()
          .then((r) => r.data)
      : null,
    ids.invoiceId
      ? q
          .from("invoices")
          .select("*")
          .eq("workspace_id", ws.id)
          .eq("id", ids.invoiceId)
          .maybeSingle()
          .then((r) => r.data)
      : null,
    ids.jobId
      ? q
          .from("jobs")
          .select("*")
          .eq("workspace_id", ws.id)
          .eq("id", ids.jobId)
          .maybeSingle()
          .then((r) => r.data)
      : null,
    ids.appointmentId
      ? q
          .from("appointments")
          .select("*")
          .eq("workspace_id", ws.id)
          .eq("id", ids.appointmentId)
          .maybeSingle()
          .then((r) => r.data)
      : null,
    ids.subcontractorId
      ? q
          .from("subcontractors")
          .select("*")
          .eq("workspace_id", ws.id)
          .eq("id", ids.subcontractorId)
          .maybeSingle()
          .then((r) => r.data)
      : null,
    ids.supplierQuoteId
      ? q
          .from("supplier_quotes")
          .select("*, suppliers(name, email)")
          .eq("workspace_id", ws.id)
          .eq("id", ids.supplierQuoteId)
          .maybeSingle()
          .then((r) => r.data)
      : null,
    ids.reviewId
      ? q
          .from("reviews")
          .select("*")
          .eq("workspace_id", ws.id)
          .eq("id", ids.reviewId)
          .maybeSingle()
          .then((r) => r.data)
      : null,
    ids.jobId
      ? q
          .from("job_updates")
          .select("notes, progress_pct, created_at")
          .eq("workspace_id", ws.id)
          .eq("job_id", ids.jobId)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle()
          .then((r) => r.data)
      : null,
  ]);

  // Conversation state since the run started (for "stop when they reply").
  let thread: Record<string, unknown> | null = null;
  if (ids.contactId) {
    const since = run.startedAt;
    const [{ count: inbound }, { count: outbound }] = await Promise.all([
      q
        .from("messages")
        .select("id", { count: "exact", head: true })
        .eq("workspace_id", ws.id)
        .eq("contact_id", ids.contactId)
        .eq("direction", "inbound")
        .gt("created_at", since),
      q
        .from("messages")
        .select("id", { count: "exact", head: true })
        .eq("workspace_id", ws.id)
        .eq("contact_id", ids.contactId)
        .eq("direction", "outbound")
        .in("status", SENT)
        .neq("channel", "internal")
        .gte("created_at", since),
    ]);
    thread = { id: ids.threadId ?? null, replied_since_start: (inbound ?? 0) > 0, answered: (outbound ?? 0) > 0 };
  }

  let hasReview = false;
  if (ids.contactId) {
    const { count } = await q.from("reviews").select("id", { count: "exact", head: true }).eq("workspace_id", ws.id).eq("contact_id", ids.contactId);
    hasReview = (count ?? 0) > 0;
  }

  const first = (name: string | null | undefined) => (name ? name.trim().split(/\s+/)[0] : "there");
  const ctx: Ctx = {
    trigger: run.trigger,
    nodes: run.nodes,
    workspace: {
      id: ws.id,
      name: ws.name,
      owner: ws.owner_display_name || ws.name,
      timezone: ws.timezone,
      currency: ws.currency,
      budget_threshold_cents: typeof s.budget_threshold_cents === "number" ? s.budget_threshold_cents : DEFAULT_BUDGET_THRESHOLD_CENTS,
      missed_call_text_back: (typeof s.missed_call_text_back === "string" && s.missed_call_text_back ? s.missed_call_text_back : DEFAULT_TEXT_BACK).replace(
        /\{company\}/g,
        ws.name,
      ),
      review_link: typeof s.review_link === "string" ? s.review_link : "",
    },
    // Terms as used mid-sentence; client/crew are aliases for customer/field_team.
    terminology: Object.fromEntries(
      (
        [
          ["site_visit", "site_visit"],
          ["quote", "quote"],
          ["job", "job"],
          ["customer", "customer"],
          ["field_team", "field_team"],
          ["client", "customer"],
          ["crew", "field_team"],
        ] as const
      ).map(([k, t]) => [k, term(ws.terminology, t).toLowerCase()]),
    ),
    contact: contact
      ? {
          ...contact,
          first_name: first(contact.full_name),
          display_name: contact.full_name || contact.phone || contact.email || "New lead",
          has_review: hasReview,
        }
      : null,
    enquiry: enquiry
      ? {
          ...enquiry,
          stage_key: (enquiry.pipeline_stages as { key?: string } | null)?.key ?? null,
          budget: money(enquiry.budget_cents),
          estimated_value: money(enquiry.estimated_value_cents),
        }
      : null,
    thread,
    quote: quote ? { ...quote, total: money(quote.total_cents), link: quote.public_token ? quotePortalUrl(ws, quote.public_token) : "" } : null,
    invoice: invoice
      ? {
          ...invoice,
          balance: money(invoice.amount_cents + invoice.late_fee_cents - invoice.paid_cents),
          amount: money(invoice.amount_cents),
          due_date: invoice.due_on ? formatInTimeZone(new Date(`${invoice.due_on}T12:00:00Z`), "UTC", "MMM d") : "",
          pay_link: payLink(invoice),
          pay_text: payLink(invoice) ? `You can pay here: ${payLink(invoice)}` : "Reply here if you have any questions.",
        }
      : null,
    job: job ? { ...job, latest_update: jobUpdate?.notes ?? "good progress today.", progress_pct: jobUpdate?.progress_pct ?? job.progress_pct } : null,
    appointment: appointment
      ? {
          ...appointment,
          date: formatInTimeZone(new Date(appointment.starts_at), ws.timezone, "EEEE, MMM d"),
          time: formatInTimeZone(new Date(appointment.starts_at), ws.timezone, "h:mm a"),
        }
      : null,
    subcontractor: sub,
    supplier_quote: sq ? { ...sq, total: money(sq.total_cents), budget: money(sq.budget_cents) } : null,
    supplier: sq ? ((sq.suppliers as { name?: string } | null) ?? { name: "Supplier" }) : null,
    review,
    ids,
  };
  // Dry runs can supply sample values for anything not in the database (e.g. a sample lead).
  if (run.sample) deepMerge(ctx, run.sample);
  return ctx;
}

function deepMerge(target: Record<string, unknown>, src: Record<string, unknown>) {
  for (const [k, v] of Object.entries(src)) {
    if (v && typeof v === "object" && !Array.isArray(v) && target[k] && typeof target[k] === "object")
      deepMerge(target[k] as Record<string, unknown>, v as Record<string, unknown>);
    else if (target[k] == null || !(v && typeof v === "object")) target[k] = v;
  }
}
