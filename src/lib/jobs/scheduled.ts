import "server-only";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { db } from "@/lib/supervisor/store";
import { localParts } from "@/lib/supervisor/time";
import { formatMoney } from "@/lib/tenant/format";
import { automationEnabled, dispatchTrigger } from "@/lib/workflows/dispatch";
import type { TriggerType } from "@/lib/workflows/schema";
import { checkWeatherRisk } from "@/lib/integrations/weather";

/**
 * Scheduled automations (spec 17). One hourly UTC cron; each workspace runs the jobs whose local
 * hour matches (weather 6 AM, sub paperwork 7 AM, reminders, payment nudges 9 AM, reactivation
 * Monday 9 AM, client updates 4 PM). Finders only pick subjects; the automation's workflow does the
 * work, so switching an automation off stops it here and in dispatch.
 */

export const SCHEDULED_JOBS = {
  lead_reactivation: { automation: "old_lead_reactivation", hour: 9, dow: 1, label: "Old lead reactivation (Mon 9 AM)" },
  weather: { automation: "weather_reschedule", hour: 6, label: "Weather check (6 AM)" },
  sub_insurance: { automation: "sub_insurance_watch", hour: 7, label: "Sub insurance watch (7 AM)" },
  payment_reminders: { automation: "payment_reminders", hour: 9, label: "Invoice reminders (9 AM)" },
  daily_update: { automation: "daily_client_update", hour: 16, label: "Daily client updates (4 PM)" },
  appointment_reminders: { automation: "survey_reminders", hour: null, label: "Appointment reminders (hourly)" },
  review_requests: { automation: "review_request", hour: null, label: "Review requests (hourly)" },
  quote_events: { automation: null, hour: null, label: "Quote review and lost quotes (hourly)" },
  payment_receipts: { automation: "payment_received_receipt", hour: null, label: "Payment receipts (hourly)" },
} as const;
export type ScheduledJobKey = keyof typeof SCHEDULED_JOBS;

interface Ws {
  id: string;
  timezone: string;
  currency: string;
  locale: string;
  weather: Record<string, unknown>;
  trade_preset: string;
}

type Fire = (type: TriggerType, payload: Record<string, unknown>, dedupeKey: string) => Promise<void>;

export async function runScheduledAutomations(now = new Date(), opts: { workspaceId?: string; only?: ScheduledJobKey; force?: boolean } = {}) {
  let q = db().from("workspaces").select("id, timezone, currency, locale, weather, trade_preset").is("suspended_at", null);
  if (opts.workspaceId) q = q.eq("id", opts.workspaceId);
  const { data: workspaces } = await q;
  const { startRuns } = await import("@/inngest/handlers");
  const summary: Record<string, number> = {};

  for (const raw of workspaces ?? []) {
    const ws = { ...raw, weather: (raw.weather ?? {}) as Record<string, unknown> } as Ws;
    const { minutes, dow } = localParts(now, ws.timezone);
    const hour = Math.floor(minutes / 60);
    const fire: Fire = async (type, payload, dedupeKey) => {
      const r = await dispatchTrigger({ workspaceId: ws.id, triggerType: type, payload, dedupeKey });
      summary[type] = (summary[type] ?? 0) + r.runIds.length;
      await startRuns(r.runIds);
    };
    for (const [key, job] of Object.entries(SCHEDULED_JOBS) as [ScheduledJobKey, (typeof SCHEDULED_JOBS)[ScheduledJobKey]][]) {
      if (opts.only && opts.only !== key) continue;
      const due = opts.force || job.hour === null || (job.hour === hour && (!("dow" in job) || job.dow === dow));
      if (!due) continue;
      if (job.automation && !(await automationEnabled(ws.id, job.automation))) continue;
      try {
        await FINDERS[key](ws, now, fire, { hour, force: !!opts.force });
      } catch (e) {
        console.error(`[scheduled] ${key} failed for ${ws.id}`, e);
      }
    }
  }
  return summary;
}

const ymd = (d: Date, tz: string) => formatInTimeZone(d, tz, "yyyy-MM-dd");
const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const startOfLocalDay = (date: string, tz: string) => fromZonedTime(`${date}T00:00:00`, tz);

const FINDERS: Record<ScheduledJobKey, (ws: Ws, now: Date, fire: Fire, o: { hour: number; force: boolean }) => Promise<void>> = {
  async lead_reactivation(ws, now, fire) {
    const cutoff = new Date(now.getTime() - 90 * 86_400_000).toISOString();
    const week = formatInTimeZone(now, ws.timezone, "RRRR-II");
    const { data } = await db()
      .from("enquiries")
      .select("id, contact_id, contacts!inner(last_activity_at, do_not_contact, created_at)")
      .eq("workspace_id", ws.id)
      .is("won_at", null)
      .is("lost_at", null)
      .eq("contacts.do_not_contact", false)
      .lt("contacts.last_activity_at", cutoff)
      .limit(25);
    for (const e of data ?? []) await fire("lead_reactivation", { contactId: e.contact_id, enquiryId: e.id }, `reactivate:${e.contact_id}:${week}`);
  },

  async weather(ws, now, fire) {
    const tomorrow = addDays(ymd(now, ws.timezone), 1);
    const risk = await checkWeatherRisk(ws, tomorrow);
    if (!risk.risky) return;
    const from = startOfLocalDay(tomorrow, ws.timezone).toISOString();
    const to = startOfLocalDay(addDays(tomorrow, 1), ws.timezone).toISOString();
    const { data } = await db()
      .from("appointments")
      .select("id, contact_id, job_id, jobs!inner(weather_sensitive)")
      .eq("workspace_id", ws.id)
      .in("status", ["booked", "confirmed", "rescheduled"])
      .gte("starts_at", from)
      .lt("starts_at", to)
      .eq("jobs.weather_sensitive", true);
    for (const a of data ?? [])
      await fire(
        "weather_risk",
        { appointmentId: a.id, jobId: a.job_id, contactId: a.contact_id, reason: risk.reason, forecast: risk.forecast },
        `weather:${a.id}:${tomorrow}`,
      );
  },

  async sub_insurance(ws, now, fire) {
    const today = ymd(now, ws.timezone);
    const limit = addDays(today, 30);
    const { data } = await db()
      .from("subcontractors")
      .select("id, coi_expires_on, license_expires_on")
      .eq("workspace_id", ws.id)
      .or(`and(coi_expires_on.gte.${today},coi_expires_on.lte.${limit}),and(license_expires_on.gte.${today},license_expires_on.lte.${limit})`);
    for (const s of data ?? []) {
      if (s.coi_expires_on && s.coi_expires_on >= today && s.coi_expires_on <= limit)
        await fire(
          "sub_insurance_expiring",
          { subcontractorId: s.id, document: "insurance certificate", expires_on: s.coi_expires_on },
          `subdoc:${s.id}:coi:${s.coi_expires_on}`,
        );
      if (s.license_expires_on && s.license_expires_on >= today && s.license_expires_on <= limit)
        await fire(
          "sub_insurance_expiring",
          { subcontractorId: s.id, document: "license", expires_on: s.license_expires_on },
          `subdoc:${s.id}:license:${s.license_expires_on}`,
        );
    }
  },

  async payment_reminders(ws, now, fire) {
    const today = ymd(now, ws.timezone);
    const fmtDate = (d: string) => formatInTimeZone(new Date(`${d}T12:00:00Z`), "UTC", "MMM d");
    // Past due and still open → overdue.
    await db().from("invoices").update({ status: "overdue" }).eq("workspace_id", ws.id).in("status", ["sent", "partially_paid"]).lt("due_on", today);
    const stages: { stage: string; due: string; when: (d: string) => string }[] = [
      { stage: "before", due: addDays(today, 3), when: (d) => `is due on ${fmtDate(d)}` },
      { stage: "due", due: today, when: () => "is due today" },
      { stage: "overdue", due: addDays(today, -7), when: (d) => `was due on ${fmtDate(d)}` },
    ];
    for (const s of stages) {
      const { data } = await db()
        .from("invoices")
        .select("id, contact_id, job_id, due_on")
        .eq("workspace_id", ws.id)
        .in("status", ["sent", "partially_paid", "overdue"])
        .eq("due_on", s.due);
      for (const inv of data ?? [])
        await fire(
          "invoice_due",
          { invoiceId: inv.id, contactId: inv.contact_id, jobId: inv.job_id, stage: s.stage, when_text: s.when(inv.due_on!) },
          `invoice:${inv.id}:${s.stage}`,
        );
    }
  },

  async daily_update(ws, now, fire) {
    const today = ymd(now, ws.timezone);
    const from = startOfLocalDay(today, ws.timezone).toISOString();
    const { data } = await db()
      .from("job_updates")
      .select("job_id, jobs!inner(contact_id, status)")
      .eq("workspace_id", ws.id)
      .gte("created_at", from)
      .is("shared_with_client_at", null)
      .eq("jobs.status", "in_progress");
    const seen = new Set<string>();
    for (const u of data ?? []) {
      if (seen.has(u.job_id)) continue;
      seen.add(u.job_id);
      await fire("job_update", { jobId: u.job_id, contactId: (u.jobs as { contact_id: string }).contact_id }, `jobupdate:${u.job_id}:${today}`);
    }
  },

  async appointment_reminders(ws, now, fire, o) {
    const live = ["booked", "confirmed", "rescheduled"];
    const { data: soon } = await db()
      .from("appointments")
      .select("id, contact_id, enquiry_id")
      .eq("workspace_id", ws.id)
      .eq("kind", "site_visit")
      .in("status", live)
      .is("reminder_24h_sent_at", null)
      .gte("starts_at", new Date(now.getTime() + 20 * 3600_000).toISOString())
      .lte("starts_at", new Date(now.getTime() + 28 * 3600_000).toISOString());
    for (const a of soon ?? [])
      await fire(
        "appointment_reminder",
        { appointmentId: a.id, contactId: a.contact_id, enquiryId: a.enquiry_id, which: "day_before", when_text: "tomorrow", field: "reminder_24h_sent_at" },
        `remind:${a.id}:24h`,
      );

    if (o.hour === 7 || o.force) {
      const today = ymd(now, ws.timezone);
      const { data: todays } = await db()
        .from("appointments")
        .select("id, contact_id, enquiry_id")
        .eq("workspace_id", ws.id)
        .eq("kind", "site_visit")
        .in("status", live)
        .is("reminder_morning_sent_at", null)
        .gte("starts_at", now.toISOString())
        .lt("starts_at", startOfLocalDay(addDays(today, 1), ws.timezone).toISOString());
      for (const a of todays ?? [])
        await fire(
          "appointment_reminder",
          { appointmentId: a.id, contactId: a.contact_id, enquiryId: a.enquiry_id, which: "morning", when_text: "today", field: "reminder_morning_sent_at" },
          `remind:${a.id}:morning`,
        );
    }

    const { data: missed } = await db()
      .from("appointments")
      .select("id, contact_id, enquiry_id")
      .eq("workspace_id", ws.id)
      .eq("status", "no_show")
      .gte("updated_at", new Date(now.getTime() - 24 * 3600_000).toISOString());
    for (const a of missed ?? [])
      await fire("appointment_reminder", { appointmentId: a.id, contactId: a.contact_id, enquiryId: a.enquiry_id, which: "no_show" }, `remind:${a.id}:no_show`);
  },

  async review_requests(ws, now, fire) {
    const { data } = await db()
      .from("jobs")
      .select("id, contact_id")
      .eq("workspace_id", ws.id)
      .eq("status", "completed")
      .gte("completed_at", new Date(now.getTime() - 3 * 86_400_000).toISOString());
    for (const j of data ?? []) await fire("job_completed", { jobId: j.id, contactId: j.contact_id }, `review:${j.id}`);
  },

  async quote_events(ws, now, fire) {
    const since = new Date(now.getTime() - 3 * 86_400_000).toISOString();
    if (await automationEnabled(ws.id, "quote_ready_review")) {
      const { data } = await db().from("quotes").select("id, contact_id, enquiry_id").eq("workspace_id", ws.id).eq("status", "in_review");
      for (const qr of data ?? [])
        await fire("quote_in_review", { quoteId: qr.id, contactId: qr.contact_id, enquiryId: qr.enquiry_id }, `quote-review:${qr.id}`);
    }
    if (await automationEnabled(ws.id, "lost_quote_winback")) {
      const { data } = await db()
        .from("quotes")
        .select("id, contact_id, enquiry_id")
        .eq("workspace_id", ws.id)
        .in("status", ["declined", "expired"])
        .gte("decided_at", since);
      for (const qr of data ?? []) await fire("quote_lost", { quoteId: qr.id, contactId: qr.contact_id, enquiryId: qr.enquiry_id }, `quote-lost:${qr.id}`);
    }
  },

  async payment_receipts(ws, now, fire) {
    const { data } = await db()
      .from("payments")
      .select("id, amount_cents, invoice_id, invoices!inner(contact_id, receipt_sent_at)")
      .eq("workspace_id", ws.id)
      .gte("received_at", new Date(now.getTime() - 2 * 86_400_000).toISOString());
    for (const p of data ?? []) {
      const inv = p.invoices as { contact_id: string; receipt_sent_at: string | null };
      await fire(
        "payment_recorded",
        {
          invoiceId: p.invoice_id,
          contactId: inv.contact_id,
          amount: formatMoney(p.amount_cents, { currency: ws.currency, locale: ws.locale, timezone: ws.timezone }),
        },
        `payment:${p.id}`,
      );
    }
  },
};
