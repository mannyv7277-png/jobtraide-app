/**
 * Workflow templates for the 18 automations (spec 11 + 14). Each automation is a workflow run by
 * its agent; provisioning creates them active and the automation toggle gates their runs.
 * Message templates use {{...}} placeholders filled from the run context at send time, so terms
 * ({{terminology.site_visit}}), names and currency come from the workspace, never from code.
 */
import seedGraph from "./templates/new-lead-qualify-book.json";
import type { TriggerType, WorkflowGraph, WorkflowNode, WorkflowEdge } from "./schema";

export interface WorkflowTemplate {
  trigger_type: TriggerType;
  trigger_config?: Record<string, unknown>;
  description: string;
  graph: WorkflowGraph;
}

type N = WorkflowNode;
const node = (id: string, type: N["type"], x: number, y: number, label: string, subtitle: string | undefined, config: Record<string, unknown> = {}): N => ({
  id,
  type,
  position: { x, y },
  data: { label, ...(subtitle ? { subtitle } : {}), config },
});
const edge = (source: string, target: string, sourceHandle?: string): WorkflowEdge => ({
  id: `e-${source}-${target}${sourceHandle ? `-${sourceHandle}` : ""}`,
  source,
  target,
  ...(sourceHandle ? { sourceHandle, label: sourceHandle } : {}),
});
/** Lay out a straight chain left to right. */
function chain(nodes: N[], extraEdges: WorkflowEdge[] = [], skipChain: [string, string][] = []): WorkflowGraph {
  const edges: WorkflowEdge[] = [];
  for (let i = 0; i < nodes.length - 1; i++) {
    const a = nodes[i]!;
    const b = nodes[i + 1]!;
    if (a.type === "end" || skipChain.some(([s, t]) => s === a.id && t === b.id)) continue;
    if (a.type === "condition" || a.type === "approval") continue; // branch edges are explicit
    edges.push(edge(a.id, b.id));
  }
  return { nodes, edges: [...edges, ...extraEdges], viewport: { x: 0, y: 0, zoom: 0.8 } };
}
const X = (i: number) => i * 280;

const trigger = (type: TriggerType, label: string, subtitle: string, extra: Record<string, unknown> = {}) =>
  node("t1", "trigger", 0, 200, label, subtitle, { trigger_type: type, ...extra });
const send = (id: string, i: number, label: string, template: string, extra: Record<string, unknown> = {}, y = 200) =>
  node(id, "channel_action", X(i), y, label, String(extra.channel ?? "preferred") === "preferred" ? "Their preferred channel" : String(extra.channel), {
    channel: "preferred",
    template,
    ...extra,
  });
const wait = (id: string, i: number, duration: string, y = 200) =>
  node(id, "wait", X(i), y, `Wait ${duration.replace("d", " days").replace("h", " hours").replace("m", " minutes")}`, "Delay", { duration });
const end = (id: string, i: number, y = 200) => node(id, "end", X(i), y, "End", undefined);
const still = (id: string, i: number, label: string, clauses: unknown[], y = 200) =>
  node(id, "condition", X(i), y, label, "otherwise stop", { logic: "and", clauses });
const task = (id: string, i: number, label: string, title: string, y = 200, priority = "normal") =>
  node(id, "crm_action", X(i), y, label, "Task for the team", { action: "create_task", params: { title, priority } });
const notify = (id: string, i: number, label: string, title: string, body: string, y = 200) =>
  node(id, "crm_action", X(i), y, label, "Notification", { action: "notify", params: { title, body } });

export const WORKFLOW_TEMPLATES: Record<string, WorkflowTemplate> = {
  // 1
  missed_call_text_back: {
    trigger_type: "missed_call",
    description: "Texts back every missed call, then the Lead Responder takes the conversation.",
    graph: chain([
      trigger("missed_call", "Missed call", "Twilio"),
      node("c1", "crm_action", X(1), 200, "Give it to the Lead Responder", "Assign", { action: "assign_agent", params: { agent_key: "lead_responder" } }),
      send("s1", 2, "Text back", "{{workspace.missed_call_text_back}}", { channel: "sms", purpose: "missed_call_text_back" }),
      end("x1", 3),
    ]),
  },
  // 2
  whatsapp_ai_247: {
    trigger_type: "inbound_message",
    trigger_config: { channels: ["whatsapp"] },
    description: "The thread's agent answers WhatsApp messages day and night.",
    graph: chain([
      trigger("inbound_message", "WhatsApp message", "Inbound", { channels: ["whatsapp"] }),
      node("a1", "ai_agent", X(1), 200, "AI Agent", "Lead Responder · Reply", { agent_key: "lead_responder", goal: "Answer the customer", mode: "reply" }),
      end("x1", 2),
    ]),
  },
  // 3 — spec 14.4
  web_lead_intake: {
    trigger_type: "lead_received",
    trigger_config: { sources: ["meta", "google", "website"] },
    description: "Instant reply, qualification and a booked first visit for every new lead.",
    graph: seedGraph as WorkflowGraph,
  },
  // 4
  speed_to_lead_escalation: {
    trigger_type: "lead_received",
    description: "Alerts the office if a new lead has no reply after 5 minutes.",
    graph: chain(
      [
        trigger("lead_received", "Lead received", "Any source"),
        wait("w1", 1, "5m"),
        still("d1", 2, "Still unanswered?", [{ field: "thread.answered", op: "is_false" }]),
        notify("n1", 3, "Alert the office", "New lead waiting 5+ minutes", "{{contact.display_name}} hasn't had a reply yet.", 100),
        task("k1", 4, "Call them", "Call {{contact.display_name}} back now (new lead, no reply yet)", 100, "urgent"),
        end("x1", 3, 320),
      ],
      [edge("d1", "n1", "true"), edge("d1", "x1", "false")],
    ),
  },
  // 5
  old_lead_reactivation: {
    trigger_type: "lead_reactivation",
    description: "Every Monday, a personal note to leads that went quiet 90+ days ago.",
    graph: chain([
      trigger("lead_reactivation", "Quiet lead found", "Mondays 9 AM"),
      send(
        "s1",
        1,
        "Personal check-in",
        "Hi {{contact.first_name}}, it's {{workspace.owner}} from {{workspace.name}}. You asked us about a project a while back. Is it still on your list? Happy to set up a free {{terminology.site_visit}} whenever suits.",
        {
          agent_key: "nurture",
          marketing: true,
        },
      ),
      end("x1", 2),
    ]),
  },
  // 6
  nurture_21_day: {
    trigger_type: "nurture_started",
    description: "Helpful check-ins over 21 days; stops as soon as they reply.",
    graph: chain(
      [
        trigger("nurture_started", "Handed to nurture", "From the Lead Responder"),
        wait("w1", 1, "3d"),
        still("d1", 2, "No reply yet?", [{ field: "thread.replied_since_start", op: "is_false" }]),
        send("s1", 3, "Day 3 check-in", "Hi {{contact.first_name}}, just checking in from {{workspace.name}}. Any questions I can answer about your project?", {
          agent_key: "nurture",
        }),
        wait("w2", 4, "4d"),
        still("d2", 5, "Still quiet?", [{ field: "thread.replied_since_start", op: "is_false" }]),
        send(
          "s2",
          6,
          "Day 7 ideas",
          "Hi {{contact.first_name}}, a few clients this month started with a quick {{terminology.site_visit}} to get a firm number. Want me to pencil one in?",
          {
            agent_key: "nurture",
          },
        ),
        wait("w3", 7, "14d"),
        still("d3", 8, "Still quiet?", [{ field: "thread.replied_since_start", op: "is_false" }]),
        send(
          "s3",
          9,
          "Day 21 last note",
          "Hi {{contact.first_name}}, I'll stop checking in for now. Whenever you're ready, just reply here and we'll pick it up.",
          { agent_key: "nurture" },
        ),
        end("x1", 10),
        end("x2", 3, 360),
      ],
      [
        edge("d1", "s1", "true"),
        edge("d1", "x2", "false"),
        edge("d2", "s2", "true"),
        edge("d2", "x2", "false"),
        edge("d3", "s3", "true"),
        edge("d3", "x2", "false"),
      ],
    ),
  },
  // 7
  quote_follow_up: {
    trigger_type: "quote_sent",
    description: "Chases an unsigned quote at 2, 5 and 10 days, then stops and tells you.",
    graph: chain(
      [
        trigger("quote_sent", "Quote sent", "Any {{terminology.quote}}"),
        wait("w1", 1, "2d"),
        still("d1", 2, "Not signed yet?", [
          { field: "quote.status", op: "in", value: "sent,viewed" },
          { field: "thread.replied_since_start", op: "is_false" },
        ]),
        send("s1", 3, "Day 2 nudge", "Hi {{contact.first_name}}, did {{terminology.quote}} {{quote.number}} come through OK? Happy to walk you through it.", {
          agent_key: "sequence",
        }),
        wait("w2", 4, "3d"),
        still("d2", 5, "Not signed yet?", [
          { field: "quote.status", op: "in", value: "sent,viewed" },
          { field: "thread.replied_since_start", op: "is_false" },
        ]),
        send(
          "s2",
          6,
          "Day 5 nudge",
          "Hi {{contact.first_name}}, any questions on {{quote.number}} ({{quote.total}})? We can hold your start date for a few more days.",
          { agent_key: "sequence" },
        ),
        wait("w3", 7, "5d"),
        still("d3", 8, "Not signed yet?", [
          { field: "quote.status", op: "in", value: "sent,viewed" },
          { field: "thread.replied_since_start", op: "is_false" },
        ]),
        send(
          "s3",
          9,
          "Day 10 last nudge",
          "Hi {{contact.first_name}}, last note from me on {{quote.number}}. If now's not the right time, no problem at all.",
          { agent_key: "sequence" },
        ),
        task("k1", 10, "Tell the owner", "{{quote.number}} for {{contact.display_name}} is still unsigned after 10 days"),
        end("x1", 11),
        end("x2", 3, 360),
      ],
      [
        edge("d1", "s1", "true"),
        edge("d1", "x2", "false"),
        edge("d2", "s2", "true"),
        edge("d2", "x2", "false"),
        edge("d3", "s3", "true"),
        edge("d3", "x2", "false"),
      ],
    ),
  },
  // 8
  lost_quote_winback: {
    trigger_type: "quote_lost",
    description: "30 days after a lost quote, asks if plans changed.",
    graph: chain([
      trigger("quote_lost", "Quote declined or expired", ""),
      wait("w1", 1, "30d"),
      send(
        "s1",
        2,
        "Win-back note",
        "Hi {{contact.first_name}}, it's {{workspace.name}}. Have your plans changed since we last spoke? We'd be glad to do a fresh {{terminology.site_visit}}.",
        {
          agent_key: "nurture",
          marketing: true,
        },
      ),
      end("x1", 3),
    ]),
  },
  // 9
  survey_reminders: {
    trigger_type: "appointment_reminder",
    description: "Day-before and morning-of reminders; asks no-shows to rebook.",
    graph: chain(
      [
        trigger("appointment_reminder", "Appointment coming up", "Day before · morning of · no-show"),
        still("d1", 1, "Missed it?", [{ field: "trigger.which", op: "eq", value: "no_show" }]),
        send(
          "s2",
          2,
          "Offer a new time",
          "Hi {{contact.first_name}}, sorry we missed you today. Want to pick a new time for your {{terminology.site_visit}}? Just reply with a day that suits.",
          { agent_key: "scheduler" },
          80,
        ),
        send(
          "s1",
          2,
          "Send reminder",
          "Hi {{contact.first_name}}, a reminder of your {{appointment.title}} {{trigger.when_text}} at {{appointment.time}}. Reply here if you need to change it.",
          { agent_key: "scheduler" },
          320,
        ),
        node("c1", "crm_action", X(3), 320, "Mark reminder sent", "Appointment", {
          action: "mark_sent",
          params: { entity: "appointment", field: "{{trigger.field}}" },
        }),
        end("x1", 4, 200),
      ],
      [edge("d1", "s2", "true"), edge("d1", "s1", "false"), edge("s2", "x1")],
      [["s2", "s1"]],
    ),
  },
  // 10
  weather_reschedule: {
    trigger_type: "weather_risk",
    description: "At 6 AM, proposes moving weather-sensitive work when the forecast is bad.",
    graph: chain([
      trigger("weather_risk", "Bad weather tomorrow", "Checked 6 AM local"),
      node("b1", "calendar_action", X(1), 200, "Propose a new day", "Needs your OK", { action: "reschedule", require_approval: true, notify_client: true }),
      end("x1", 2),
    ]),
  },
  // 11
  daily_client_update: {
    trigger_type: "job_update",
    description: "Turns today's crew notes into a friendly update for the client.",
    graph: chain([
      trigger("job_update", "End of day", "4 PM local"),
      send(
        "s1",
        1,
        "Send today's update",
        "Hi {{contact.first_name}}, today on {{job.title}}: {{job.latest_update}} We're {{job.progress_pct}}% of the way there.",
        { agent_key: "site_ops" },
      ),
      node("c1", "crm_action", X(2), 200, "Mark shared", "Job update", { action: "mark_sent", params: { entity: "job_update" } }),
      end("x1", 3),
    ]),
  },
  // 12
  sub_insurance_watch: {
    trigger_type: "sub_insurance_expiring",
    description: "Flags subcontractors whose insurance or license expires within 30 days.",
    graph: chain([
      trigger("sub_insurance_expiring", "Paperwork expiring", "Daily 7 AM"),
      task(
        "k1",
        1,
        "Chase the paperwork",
        "Get updated {{trigger.document}} from {{subcontractor.company_name}} (expires {{trigger.expires_on}})",
        200,
        "high",
      ),
      notify(
        "n1",
        2,
        "Tell the office",
        "{{subcontractor.company_name}}: {{trigger.document}} expires {{trigger.expires_on}}",
        "Site Ops flagged it 30 days ahead.",
      ),
      end("x1", 3),
    ]),
  },
  // 13
  payment_reminders: {
    trigger_type: "invoice_due",
    description: "Friendly reminders around the due date; late fees always need your OK.",
    graph: chain(
      [
        trigger("invoice_due", "Invoice due", "Daily 9 AM"),
        send(
          "s1",
          1,
          "Payment reminder",
          "Hi {{contact.first_name}}, a friendly note that invoice {{invoice.number}} for {{invoice.balance}} {{trigger.when_text}}. {{invoice.pay_text}}",
          { agent_key: "payments" },
        ),
        node("c1", "crm_action", X(2), 200, "Log reminder", "Invoice", { action: "mark_sent", params: { entity: "invoice" } }),
        still("d1", 3, "7+ days overdue?", [{ field: "trigger.stage", op: "eq", value: "overdue" }]),
        node("f1", "crm_action", X(4), 100, "Propose late fee", "Needs your OK", { action: "propose_late_fee", params: { fee_pct: 2 } }),
        end("x1", 5, 200),
      ],
      [edge("d1", "f1", "true"), edge("d1", "x1", "false")],
    ),
  },
  // 14
  supplier_price_watch: {
    trigger_type: "supplier_quote_received",
    description: "Reads supplier quotes and flags prices more than 5% over budget or last price.",
    graph: chain(
      [
        trigger("supplier_quote_received", "Supplier quote read", "Inbound email"),
        still("d1", 1, "Over 5%?", [{ field: "supplier_quote.flagged", op: "is_true" }]),
        notify(
          "n1",
          2,
          "Flag it",
          "{{supplier.name}} prices up {{supplier_quote.variance_pct}}%",
          "Quote total {{supplier_quote.total}} vs budget {{supplier_quote.budget}}.",
          100,
        ),
        task("k1", 3, "Review the quote", "Review {{supplier.name}} quote: {{supplier_quote.variance_pct}}% over", 100, "high"),
        end("x1", 4, 200),
      ],
      [edge("d1", "n1", "true"), edge("d1", "x1", "false")],
    ),
  },
  // 15
  quote_ready_review: {
    trigger_type: "quote_in_review",
    description: "Tells you when a quote is ready for review and nudges after 24 hours.",
    graph: chain(
      [
        trigger("quote_in_review", "Quote submitted for review", ""),
        notify("n1", 1, "Tell the owner", "{{quote.number}} is ready for your review", "{{contact.display_name}} · {{quote.total}}"),
        wait("w1", 2, "24h"),
        still("d1", 3, "Still waiting?", [{ field: "quote.status", op: "eq", value: "in_review" }]),
        notify("n2", 4, "Nudge", "{{quote.number}} has waited 24 hours for review", "{{contact.display_name}} · {{quote.total}}", 100),
        end("x1", 5, 200),
      ],
      [edge("d1", "n2", "true"), edge("d1", "x1", "false")],
    ),
  },
  // 16
  payment_received_receipt: {
    trigger_type: "payment_recorded",
    description: "Sends a thank-you receipt when a payment comes in.",
    graph: chain([
      trigger("payment_recorded", "Payment recorded", ""),
      send(
        "s1",
        1,
        "Thank-you receipt",
        "Thanks {{contact.first_name}}! We received {{trigger.amount}} for invoice {{invoice.number}}. Balance now {{invoice.balance}}.",
        { agent_key: "payments" },
      ),
      node("c1", "crm_action", X(2), 200, "Mark receipt sent", "Invoice", { action: "mark_sent", params: { entity: "receipt" } }),
      end("x1", 3),
    ]),
  },
  // 17
  review_request: {
    trigger_type: "job_completed",
    description: "A day after completion, asks for a Google review, with one reminder.",
    graph: chain(
      [
        trigger("job_completed", "Job completed", ""),
        wait("w1", 1, "1d"),
        send(
          "s1",
          2,
          "Ask for a review",
          "Hi {{contact.first_name}}, thanks for choosing {{workspace.name}} for {{job.title}}! If you're happy with the work, a quick Google review would mean a lot: {{workspace.review_link}}",
          { agent_key: "reputation" },
        ),
        wait("w2", 3, "4d"),
        still("d1", 4, "No review yet?", [{ field: "contact.has_review", op: "is_false" }]),
        send(
          "s2",
          5,
          "One reminder",
          "Hi {{contact.first_name}}, just a gentle reminder about that review. Thanks again! {{workspace.review_link}}",
          { agent_key: "reputation" },
          100,
        ),
        end("x1", 6, 200),
      ],
      [edge("d1", "s2", "true"), edge("d1", "x1", "false")],
    ),
  },
  // 18
  review_reply_drafts: {
    trigger_type: "review_received",
    description: "Drafts a reply to each new review for your OK.",
    graph: chain(
      [
        trigger("review_received", "New review", "Google"),
        node("p1", "approval", X(1), 200, "Approve the reply", "Needs your OK", {
          title: "Reply to {{review.author_name}}'s {{review.rating}}★ review?",
          summary: "{{review.reply_draft}}",
        }),
        node("c1", "crm_action", X(2), 100, "Mark replied", "Review", { action: "mark_sent", params: { entity: "review" } }),
        end("x1", 3, 200),
      ],
      [edge("p1", "c1", "approved"), edge("p1", "x1", "declined")],
    ),
  },
};
