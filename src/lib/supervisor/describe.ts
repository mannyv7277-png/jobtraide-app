import "server-only";
import { formatDateTime, formatMoney } from "@/lib/tenant/format";
import { term } from "@/lib/tenant/terminology";
import { contactName, db, type FullWorkspace } from "./store";
import type { GuardedAction } from "./types";

const CHANNEL_LABEL: Record<string, string> = { sms: "text", whatsapp: "WhatsApp", email: "email", voice: "call", web: "message", internal: "note" };

export interface ApprovalCopy {
  title: string;
  summary: string;
  draftBody?: string;
  links: { contact_id?: string; thread_id?: string; enquiry_id?: string; job_id?: string; quote_id?: string; invoice_id?: string };
}

/** Card copy for a "Needs your OK" approval (spec 9.4 item 4). */
export async function describeApproval(action: GuardedAction, ws: FullWorkspace, reason: string): Promise<ApprovalCopy> {
  const fmt = { currency: ws.currency, locale: ws.locale, timezone: ws.timezone };
  const terms = ws.terminology;
  switch (action.type) {
    case "send_message": {
      const name = await contactName(ws.id, action.contactId);
      return {
        title: `Send this ${CHANNEL_LABEL[action.channel] ?? "message"} to ${name}?`,
        summary: reason,
        draftBody: action.body,
        links: { contact_id: action.contactId, thread_id: action.threadId },
      };
    }
    case "apply_late_fee": {
      const { data: inv } = await db()
        .from("invoices")
        .select("number, amount_cents, due_on, contact_id, job_id, stage_label")
        .eq("workspace_id", ws.id)
        .eq("id", action.invoiceId)
        .maybeSingle();
      const name = await contactName(ws.id, inv?.contact_id);
      const days = inv?.due_on ? Math.max(0, Math.floor((Date.now() - new Date(`${inv.due_on}T00:00:00Z`).getTime()) / 86_400_000)) : null;
      return {
        title: `Add a ${action.feePct}% late fee for ${name}?`,
        summary: `${inv?.stage_label ?? inv?.number ?? "Invoice"} (${formatMoney(inv?.amount_cents ?? 0, fmt)})${days ? ` is ${days} days overdue` : " is overdue"}. ${action.reason ?? reason}`,
        links: { contact_id: inv?.contact_id ?? undefined, invoice_id: action.invoiceId, job_id: inv?.job_id ?? undefined },
      };
    }
    case "apply_discount": {
      const { data: q } = await db()
        .from("quotes")
        .select("number, total_cents, contact_id, enquiry_id, job_id")
        .eq("workspace_id", ws.id)
        .eq("id", action.quoteId)
        .maybeSingle();
      const name = await contactName(ws.id, q?.contact_id);
      const saving = q ? Math.round(((q.total_cents ?? 0) * action.discountPct) / 100) : 0;
      return {
        title: `Offer ${name} a ${action.discountPct}% saving?`,
        summary: `${q?.number ?? term(terms, "quote")} would drop by ${formatMoney(saving, fmt)}. ${action.reason ?? reason}`,
        links: { contact_id: q?.contact_id ?? undefined, quote_id: action.quoteId, enquiry_id: q?.enquiry_id ?? undefined, job_id: q?.job_id ?? undefined },
      };
    }
    case "book_appointment": {
      const name = await contactName(ws.id, action.contactId);
      return {
        title: `Book a ${term(terms, "site_visit").toLowerCase()} for ${name} · ${formatDateTime(action.startsAt, fmt, "EEE MMM d, h:mm a")}?`,
        summary: reason,
        links: { contact_id: action.contactId, enquiry_id: action.enquiryId },
      };
    }
    case "reschedule_appointment": {
      const { data: appt } = await db()
        .from("appointments")
        .select("title, contact_id, job_id, enquiry_id")
        .eq("workspace_id", ws.id)
        .eq("id", action.appointmentId)
        .maybeSingle();
      return {
        title: `Move ${appt?.title ?? "the appointment"} to ${formatDateTime(action.newStartsAt, fmt, "EEE MMM d, h:mm a")}?`,
        summary: action.reason || reason,
        links: { contact_id: appt?.contact_id ?? undefined, job_id: appt?.job_id ?? undefined, enquiry_id: appt?.enquiry_id ?? undefined },
      };
    }
    case "send_quote": {
      const { data: q } = await db().from("quotes").select("number, contact_id, total_cents").eq("workspace_id", ws.id).eq("id", action.quoteId).maybeSingle();
      const name = await contactName(ws.id, q?.contact_id);
      return {
        title: `Send ${q?.number ?? term(terms, "quote")} to ${name}?`,
        summary: `${formatMoney(q?.total_cents ?? 0, fmt)}. ${reason}`,
        links: { contact_id: q?.contact_id ?? undefined, quote_id: action.quoteId },
      };
    }
    case "purchase_order": {
      const { data: sq } = await db()
        .from("supplier_quotes")
        .select("total_cents, job_id, suppliers(name)")
        .eq("workspace_id", ws.id)
        .eq("id", action.supplierQuoteId)
        .maybeSingle();
      const supplier = (sq?.suppliers as { name?: string } | null)?.name ?? "the supplier";
      return {
        title: `Place the order with ${supplier}?`,
        summary: `${formatMoney(sq?.total_cents ?? 0, fmt)}. ${reason}`,
        links: { job_id: sq?.job_id ?? undefined },
      };
    }
    case "request_approval": {
      const inner = await describeApproval(action.action, ws, reason);
      return { ...inner, title: action.title, summary: action.summary ?? inner.summary };
    }
    default:
      return { title: `Allow ${action.type.replace(/_/g, " ")}?`, summary: reason, links: {} };
  }
}
