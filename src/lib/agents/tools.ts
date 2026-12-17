import "server-only";
import { z } from "zod";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { formatMoney } from "@/lib/tenant/format";
import { db, type FullWorkspace } from "@/lib/supervisor/store";
import { inWindow, localParts, BUSINESS_HOURS } from "@/lib/supervisor/time";
import type { Channel, GuardedAction } from "@/lib/supervisor/types";

/**
 * Agent tools (spec 12.3). Read tools run immediately. Write and send tools never run here: they
 * turn into GuardedActions that the runtime passes to the Supervisor guard after the model's turn.
 *
 * Tools act on the conversation the agent was started for: contact and enquiry ids come from the
 * turn context, not from the model, so an agent can't reach another customer's records.
 */

export interface TurnContext {
  ws: FullWorkspace;
  agentId: string;
  agentKey: string;
  now: Date;
  threadId: string | null;
  channel: Channel;
  contactId: string | null;
  enquiryId: string | null;
}

type ToolKind = "read" | "write" | "send";

interface ToolDef<S extends z.ZodType> {
  name: string;
  description: string;
  kind: ToolKind;
  schema: S;
  /** Agents allowed to use it; "*" = all. */
  agents: string[] | "*";
  read?: (input: z.infer<S>, ctx: TurnContext) => Promise<unknown>;
  toAction?: (input: z.infer<S>, ctx: TurnContext) => GuardedAction | { error: string };
}

function def<S extends z.ZodType>(d: ToolDef<S>): ToolDef<S> {
  return d;
}

const iso = () => z.string().describe("ISO 8601 date-time, e.g. 2026-05-14T10:00:00-07:00");

// Service area: ZIP allowlist when set, otherwise the same 3-digit ZIP prefix area as the center ZIP
// (an approximation until a geocoder is connected).
export function inServiceArea(area: Record<string, unknown>, zip: string): { in_area: boolean; reason: string } {
  const z5 = zip.trim().slice(0, 5);
  if (!/^\d{5}$/.test(z5)) return { in_area: false, reason: "Not a valid US ZIP code" };
  const allow = Array.isArray(area.zip_allowlist) ? (area.zip_allowlist as string[]) : [];
  if (allow.length)
    return allow.includes(z5) ? { in_area: true, reason: "ZIP is on the service list" } : { in_area: false, reason: "ZIP is not on the service list" };
  const center = typeof area.center_zip === "string" ? area.center_zip : null;
  if (!center) return { in_area: true, reason: "No service area set; the team will confirm" };
  const d = Math.abs(Number(z5.slice(0, 3)) - Number(center.slice(0, 3)));
  return d <= 1 ? { in_area: true, reason: `Near ${center}` } : { in_area: false, reason: `Outside the area around ${center}` };
}

/** Free slots inside business hours, minus booked appointments. Mock calendar until Google Calendar is connected. */
export async function availableSlots(ws: FullWorkspace, from: Date, to: Date, durationMin: number, now: Date) {
  const start = new Date(Math.max(from.getTime(), now.getTime() + 2 * 3600_000));
  const end = new Date(Math.min(to.getTime(), start.getTime() + 14 * 86_400_000));
  const { data: booked } = await db()
    .from("appointments")
    .select("starts_at, ends_at")
    .eq("workspace_id", ws.id)
    .neq("status", "cancelled")
    .lt("starts_at", end.toISOString())
    .gt("ends_at", start.toISOString());
  const busy: (readonly [number, number])[] = (booked ?? []).map((b) => [new Date(b.starts_at).getTime(), new Date(b.ends_at).getTime()] as const);
  // A connected Google Calendar adds its busy times (live mode only).
  const { googleBusy } = await import("@/lib/integrations/google-calendar");
  busy.push(...(await googleBusy(ws, start, end).catch(() => [])));
  const slots: { starts_at: string; ends_at: string; label: string }[] = [];
  const startTimes = ["09:00", "11:00", "14:00", "16:00"];
  for (let day = 0; day < 14 && slots.length < 6; day++) {
    const ymd = formatInTimeZone(new Date(start.getTime() + day * 86_400_000), ws.timezone, "yyyy-MM-dd");
    for (const t of startTimes) {
      const s = fromZonedTime(`${ymd}T${t}:00`, ws.timezone);
      const e = new Date(s.getTime() + durationMin * 60_000);
      if (s < start || e > end) continue;
      const { dow, minutes } = localParts(s, ws.timezone);
      if (!BUSINESS_HOURS.days.includes(dow) || !inWindow(minutes, BUSINESS_HOURS.start, BUSINESS_HOURS.end)) continue;
      if (busy.some(([bs, be]) => s.getTime() < be && e.getTime() > bs)) continue;
      slots.push({ starts_at: s.toISOString(), ends_at: e.toISOString(), label: formatInTimeZone(s, ws.timezone, "EEE MMM d, h:mm a") });
      if (slots.length >= 6) break;
    }
  }
  return slots;
}

const needContact = (ctx: TurnContext) => (ctx.contactId ? null : { error: "No customer in this conversation" });
const needEnquiry = (ctx: TurnContext) => (ctx.enquiryId ? null : { error: "No enquiry in this conversation" });

export const TOOLS = [
  def({
    name: "get_contact",
    description: "Get the customer's details, consent flags and a short history of this conversation.",
    kind: "read",
    agents: "*",
    schema: z.strictObject({}),
    async read(_i, ctx) {
      if (!ctx.contactId) return { error: "No customer in this conversation" };
      const { data } = await db()
        .from("contacts")
        .select("full_name, phone, email, address_line1, city, zip, source, sms_consent, sms_opted_out_at, do_not_contact, custom")
        .eq("workspace_id", ctx.ws.id)
        .eq("id", ctx.contactId)
        .maybeSingle();
      return data ?? { error: "Contact not found" };
    },
  }),
  def({
    name: "get_lead_history",
    description: "Get this customer's enquiries (stage, division, qualification answers) and quotes.",
    kind: "read",
    agents: ["lead_responder", "nurture", "sequence", "scheduler", "custom"],
    schema: z.strictObject({}),
    async read(_i, ctx) {
      if (!ctx.contactId) return { error: "No customer in this conversation" };
      const fmt = { currency: ctx.ws.currency, locale: ctx.ws.locale, timezone: ctx.ws.timezone };
      const [{ data: enquiries }, { data: quotes }] = await Promise.all([
        db()
          .from("enquiries")
          .select("id, summary, division_key, qualification, qualified, in_service_area, created_at, pipeline_stages(label)")
          .eq("workspace_id", ctx.ws.id)
          .eq("contact_id", ctx.contactId)
          .order("created_at", { ascending: false })
          .limit(5),
        db().from("quotes").select("id, number, status, total_cents, sent_at").eq("workspace_id", ctx.ws.id).eq("contact_id", ctx.contactId).limit(5),
      ]);
      return {
        enquiries: enquiries ?? [],
        quotes: (quotes ?? []).map((q) => ({ ...q, total: formatMoney(q.total_cents, fmt) })),
      };
    },
  }),
  def({
    name: "check_service_area",
    description: "Check whether a ZIP code is inside the service area.",
    kind: "read",
    agents: ["lead_responder", "scheduler", "custom"],
    schema: z.strictObject({ zip: z.string().describe("5-digit US ZIP code") }),
    async read(i, ctx) {
      const r = inServiceArea(ctx.ws.service_area, i.zip);
      if (ctx.enquiryId) await db().from("enquiries").update({ in_service_area: r.in_area }).eq("workspace_id", ctx.ws.id).eq("id", ctx.enquiryId);
      return r;
    },
  }),
  def({
    name: "get_calendar_availability",
    description: "List open appointment slots between two times.",
    kind: "read",
    agents: ["lead_responder", "scheduler", "custom"],
    schema: z.strictObject({ from: iso(), to: iso(), duration_minutes: z.number().int().describe("Usually 60") }),
    async read(i, ctx) {
      const from = new Date(i.from);
      const to = new Date(i.to);
      if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return { error: "from/to must be ISO dates" };
      return { timezone: ctx.ws.timezone, slots: await availableSlots(ctx.ws, from, to, Math.min(240, Math.max(15, i.duration_minutes || 60)), ctx.now) };
    },
  }),
  def({
    name: "get_invoice",
    description: "Get an invoice with payments and days overdue.",
    kind: "read",
    agents: ["payments", "custom"],
    schema: z.strictObject({ invoice_id: z.string() }),
    async read(i, ctx) {
      const { data } = await db()
        .from("invoices")
        .select("number, stage_label, status, amount_cents, paid_cents, late_fee_cents, due_on, payment_link_url")
        .eq("workspace_id", ctx.ws.id)
        .eq("id", i.invoice_id)
        .maybeSingle();
      if (!data) return { error: "Invoice not found" };
      const overdue = data.due_on ? Math.floor((ctx.now.getTime() - new Date(`${data.due_on}T00:00:00Z`).getTime()) / 86_400_000) : null;
      return { ...data, days_overdue: overdue && overdue > 0 ? overdue : 0 };
    },
  }),
  def({
    name: "get_quote",
    description: "Get a quote's status, total and line items.",
    kind: "read",
    agents: ["sequence", "nurture", "custom"],
    schema: z.strictObject({ quote_id: z.string() }),
    async read(i, ctx) {
      const { data } = await db()
        .from("quotes")
        .select("number, status, subtotal_cents, discount_cents, total_cents, line_items, sent_at")
        .eq("workspace_id", ctx.ws.id)
        .eq("id", i.quote_id)
        .maybeSingle();
      return data ?? { error: "Quote not found" };
    },
  }),

  // Writes: become guarded actions -------------------------------------------------------------
  def({
    name: "update_qualification",
    description: "Save the customer's answers to qualification questions, using the question keys.",
    kind: "write",
    agents: ["lead_responder", "custom"],
    schema: z.strictObject({
      answers: z.array(z.strictObject({ key: z.string(), value: z.string() })),
      division_key: z.string().optional().describe("Division the project belongs to, if clear"),
    }),
    toAction(i, ctx) {
      const err = needEnquiry(ctx);
      if (err) return err;
      const answers = Object.fromEntries(i.answers.filter((a) => a.key && !a.key.startsWith("_")).map((a) => [a.key, a.value]));
      return { type: "update_qualification", enquiryId: ctx.enquiryId!, answers, divisionKey: i.division_key };
    },
  }),
  def({
    name: "qualify_lead",
    description: "Mark the lead qualified or not, with a 0-100 score and a short reason.",
    kind: "write",
    agents: ["lead_responder", "custom"],
    schema: z.strictObject({ qualified: z.boolean(), score: z.number(), reason: z.string() }),
    toAction(i, ctx) {
      return needEnquiry(ctx) ?? { type: "qualify_lead", enquiryId: ctx.enquiryId!, qualified: i.qualified, score: i.score, reason: i.reason };
    },
  }),
  def({
    name: "update_stage",
    description: "Move the enquiry to a pipeline stage by key (e.g. contacted, qualified, site_visit_booked, lost).",
    kind: "write",
    agents: "*",
    schema: z.strictObject({ stage_key: z.string() }),
    toAction(i, ctx) {
      return needEnquiry(ctx) ?? { type: "update_stage", enquiryId: ctx.enquiryId!, stageKey: i.stage_key };
    },
  }),
  def({
    name: "book_appointment",
    description: "Book a slot the customer chose (from get_calendar_availability). The Supervisor may ask the owner first.",
    kind: "write",
    agents: ["lead_responder", "scheduler", "custom"],
    schema: z.strictObject({ starts_at: iso(), ends_at: iso(), kind: z.enum(["site_visit", "follow_up"]) }),
    toAction(i, ctx) {
      return (
        needContact(ctx) ?? {
          type: "book_appointment",
          contactId: ctx.contactId!,
          enquiryId: ctx.enquiryId ?? undefined,
          startsAt: new Date(i.starts_at).toISOString(),
          endsAt: new Date(i.ends_at).toISOString(),
          kind: i.kind,
        }
      );
    },
  }),
  def({
    name: "reschedule_appointment",
    description: "Move an existing appointment to a new start time.",
    kind: "write",
    agents: ["scheduler", "custom"],
    schema: z.strictObject({ appointment_id: z.string(), new_starts_at: iso(), reason: z.string() }),
    toAction(i) {
      return { type: "reschedule_appointment", appointmentId: i.appointment_id, newStartsAt: new Date(i.new_starts_at).toISOString(), reason: i.reason };
    },
  }),
  def({
    name: "create_task",
    description: "Create a task for the team.",
    kind: "write",
    agents: "*",
    schema: z.strictObject({ title: z.string(), description: z.string().optional(), priority: z.enum(["low", "normal", "high", "urgent"]) }),
    toAction(i, ctx) {
      return {
        type: "create_task",
        title: i.title,
        description: i.description,
        priority: i.priority,
        contactId: ctx.contactId ?? undefined,
        enquiryId: ctx.enquiryId ?? undefined,
      };
    },
  }),
  def({
    name: "handoff_to_human",
    description: "Hand the conversation to a person and stop replying. Use for complaints, danger, firm price requests, or when asked for a person.",
    kind: "write",
    agents: "*",
    schema: z.strictObject({ reason: z.string(), urgency: z.enum(["low", "normal", "high"]) }),
    toAction(i, ctx) {
      return { type: "handoff_to_human", reason: i.reason, urgency: i.urgency, threadId: ctx.threadId ?? undefined, contactId: ctx.contactId ?? undefined };
    },
  }),
  def({
    name: "handoff_to_agent",
    description: "Pass the customer to another agent (e.g. nurture when they are not ready yet, scheduler for bookings).",
    kind: "write",
    agents: "*",
    schema: z.strictObject({
      agent_key: z.enum(["lead_responder", "nurture", "sequence", "scheduler", "payments", "site_ops", "supplier", "reputation"]),
      reason: z.string(),
    }),
    toAction(i, ctx) {
      return (
        needContact(ctx) ?? {
          type: "handoff_to_agent",
          agentKey: i.agent_key,
          contactId: ctx.contactId!,
          reason: i.reason,
          threadId: ctx.threadId ?? undefined,
        }
      );
    },
  }),
  def({
    name: "propose_discount",
    description: "Propose a discount on a quote. Always goes to the owner for approval; never promise it to the customer.",
    kind: "write",
    agents: ["sequence", "nurture", "custom"],
    schema: z.strictObject({ quote_id: z.string(), discount_pct: z.number(), reason: z.string() }),
    toAction(i) {
      return { type: "apply_discount", quoteId: i.quote_id, discountPct: Math.max(0, Math.min(50, i.discount_pct)), reason: i.reason };
    },
  }),
  def({
    name: "propose_late_fee",
    description: "Propose a late fee on an overdue invoice. Always goes to the owner for approval.",
    kind: "write",
    agents: ["payments", "custom"],
    schema: z.strictObject({ invoice_id: z.string(), fee_pct: z.number(), reason: z.string() }),
    toAction(i) {
      return { type: "apply_late_fee", invoiceId: i.invoice_id, feePct: Math.max(0, Math.min(10, i.fee_pct)), reason: i.reason };
    },
  }),
  def({
    name: "stop_sequence",
    description: "Stop a follow-up sequence for this customer.",
    kind: "write",
    agents: ["sequence", "nurture", "custom"],
    schema: z.strictObject({ sequence_key: z.string(), reason: z.string() }),
    toAction(i, ctx) {
      return needContact(ctx) ?? { type: "stop_sequence", contactId: ctx.contactId!, sequenceKey: i.sequence_key, reason: i.reason };
    },
  }),
  def({
    name: "send_message",
    description:
      "Send a message to this customer on a channel other than the current conversation. Your normal reply is sent automatically; don't use this for it.",
    kind: "send",
    agents: "*",
    schema: z.strictObject({ channel: z.enum(["sms", "whatsapp", "email"]), body: z.string(), subject: z.string().optional() }),
    toAction(i, ctx) {
      return needContact(ctx) ?? { type: "send_message", channel: i.channel, contactId: ctx.contactId!, body: i.body, subject: i.subject };
    },
  }),
] as const;

export type ToolName = (typeof TOOLS)[number]["name"];

export function toolsFor(agentKey: string) {
  return TOOLS.filter((t) => t.agents === "*" || (t.agents as string[]).includes(agentKey));
}

/** Anthropic tool definitions (JSON Schema from Zod, strict). */
export function anthropicTools(agentKey: string) {
  return toolsFor(agentKey).map((t) => {
    const { $schema: _ignored, ...schema } = z.toJSONSchema(t.schema) as Record<string, unknown>;
    void _ignored;
    return { name: t.name, description: t.description, input_schema: schema as { type: "object"; [k: string]: unknown }, strict: true };
  });
}

export type ToolOutcome = { kind: "read"; result: unknown } | { kind: "action"; action: GuardedAction } | { kind: "error"; error: string };

/** Run one tool call: reads execute, writes/sends become proposed actions. */
export async function runTool(name: string, rawInput: unknown, ctx: TurnContext): Promise<ToolOutcome> {
  const tool = toolsFor(ctx.agentKey).find((t) => t.name === name);
  if (!tool) return { kind: "error", error: `Unknown tool ${name}` };
  const parsed = (tool.schema as z.ZodType).safeParse(rawInput ?? {});
  if (!parsed.success) return { kind: "error", error: `Invalid input: ${parsed.error.issues.map((i) => i.message).join("; ")}` };
  const t = tool as unknown as ToolDef<z.ZodType>;
  if (t.kind === "read") {
    try {
      return { kind: "read", result: await t.read!(parsed.data, ctx) };
    } catch (e) {
      return { kind: "error", error: e instanceof Error ? e.message : String(e) };
    }
  }
  const action = t.toAction!(parsed.data, ctx);
  if ("error" in action) return { kind: "error", error: action.error };
  return { kind: "action", action };
}
