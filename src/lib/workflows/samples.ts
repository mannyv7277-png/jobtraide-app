import "server-only";
import { db } from "@/lib/supervisor/store";

type Payload = Record<string, unknown>;
interface Loose {
  select(cols: string): Loose;
  eq(col: string, v: unknown): Loose;
  order(col: string, o: { ascending: boolean }): Loose;
  limit(n: number): Loose;
  maybeSingle(): Promise<{ data: unknown }>;
}

/**
 * Sample trigger payloads for Test workflow: real records from this workspace where one fits (so step
 * outputs look like the real thing), otherwise a made-up lead. Dry runs never write or send.
 */
export async function samplePayload(workspaceId: string, triggerType: string, contactId?: string): Promise<{ payload: Payload; sample: Payload }> {
  const q = db();
  const latest = async <T>(table: string, cols: string): Promise<T | null> => {
    // Loosely typed on purpose: one helper reads the newest row from several tables.
    const from = (q as unknown as { from: (t: string) => Loose }).from(table);
    let b = from.select(cols).eq("workspace_id", workspaceId);
    if (contactId && ["enquiries", "quotes", "invoices", "appointments", "jobs", "reviews", "call_logs"].includes(table)) b = b.eq("contact_id", contactId);
    const { data } = await b
      .order(table === "supplier_quotes" ? "received_at" : "created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    return (data as T | null) ?? null;
  };
  const thread = async (cid: string | null | undefined) => {
    if (!cid) return undefined;
    const { data } = await q
      .from("threads")
      .select("id")
      .eq("workspace_id", workspaceId)
      .eq("contact_id", cid)
      .order("last_message_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    return data?.id;
  };

  switch (triggerType) {
    case "lead_received":
    case "inbound_message":
    case "lead_reactivation":
    case "nurture_started": {
      const e = await latest<{ id: string; contact_id: string }>("enquiries", "id, contact_id");
      if (!e) return { payload: { source: "website", lead: { name: "Sample Lead", phone: "+15555550123", zip: "00000" } }, sample: {} };
      return { payload: { source: "website", channel: "sms", contactId: e.contact_id, enquiryId: e.id, threadId: await thread(e.contact_id) }, sample: {} };
    }
    case "missed_call": {
      const c = await latest<{ id: string; contact_id: string | null }>("call_logs", "id, contact_id");
      return { payload: { callLogId: c?.id, contactId: c?.contact_id ?? contactId, threadId: await thread(c?.contact_id ?? contactId) }, sample: {} };
    }
    case "quote_sent":
    case "quote_lost":
    case "quote_in_review": {
      const r = await latest<{ id: string; contact_id: string; enquiry_id: string | null }>("quotes", "id, contact_id, enquiry_id");
      return { payload: { quoteId: r?.id, contactId: r?.contact_id, enquiryId: r?.enquiry_id }, sample: {} };
    }
    case "invoice_due":
    case "payment_recorded": {
      const r = await latest<{ id: string; contact_id: string; job_id: string | null }>("invoices", "id, contact_id, job_id");
      return { payload: { invoiceId: r?.id, contactId: r?.contact_id, jobId: r?.job_id, stage: "due", amount: "a payment" }, sample: {} };
    }
    case "appointment_reminder":
    case "weather_risk": {
      const r = await latest<{ id: string; contact_id: string; job_id: string | null }>("appointments", "id, contact_id, job_id");
      return {
        payload: { appointmentId: r?.id, contactId: r?.contact_id, jobId: r?.job_id, kind: "day_before", reason: "Heavy rain is forecast" },
        sample: {},
      };
    }
    case "job_update":
    case "job_completed": {
      const r = await latest<{ id: string; contact_id: string }>("jobs", "id, contact_id");
      return { payload: { jobId: r?.id, contactId: r?.contact_id }, sample: {} };
    }
    case "supplier_quote_received": {
      const r = await latest<{ id: string; job_id: string | null }>("supplier_quotes", "id, job_id");
      return { payload: { supplierQuoteId: r?.id, jobId: r?.job_id }, sample: {} };
    }
    case "sub_insurance_expiring": {
      const r = await latest<{ id: string }>("subcontractors", "id");
      return { payload: { subcontractorId: r?.id }, sample: {} };
    }
    case "review_received": {
      const r = await latest<{ id: string; contact_id: string | null }>("reviews", "id, contact_id");
      return {
        payload: { reviewId: r?.id, contactId: r?.contact_id ?? undefined },
        sample: r ? {} : { review: { rating: 5, body: "Great work, on time and tidy.", author_name: "Sample Client" } },
      };
    }
    default:
      return { payload: { contactId }, sample: {} };
  }
}
