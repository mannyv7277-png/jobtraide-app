import type { TriggerType, WorkflowEdge, WorkflowGraph, WorkflowNode } from "./schema";

/**
 * Deterministic "Build with AI" used without model credentials: reads trigger, channel, delays,
 * budget checks, approvals and hand-offs out of the description and lays out a valid chain.
 */
export function buildDraftFromPrompt(
  prompt: string,
  agentKeys: string[],
): { name: string; description: string; ownerAgentKey: string | null; graph: WorkflowGraph } {
  const p = prompt.toLowerCase();
  const has = (...words: string[]) => words.some((w) => p.includes(w));

  const triggers: [TriggerType, string[], string, string, string][] = [
    ["missed_call", ["missed call", "miss a call", "misses a call", "missed calls"], "Missed call", "Phone", "lead_responder"],
    ["review_received", ["review"], "New review", "Google · Facebook", "reputation"],
    ["invoice_due", ["invoice", "overdue", "unpaid", "payment reminder"], "Invoice due or overdue", "Invoices", "payments"],
    ["payment_recorded", ["payment received", "paid", "receipt"], "Payment recorded", "Payments", "payments"],
    ["quote_sent", ["quote sent", "after a quote", "after the quote", "follow up on quote", "quote follow"], "Quote sent", "Quotes", "sequence"],
    ["job_completed", ["job is done", "job completed", "finished job", "job finishes"], "Job completed", "Jobs", "reputation"],
    ["appointment_reminder", ["reminder", "appointment", "site visit"], "Appointment coming up", "Calendar", "scheduler"],
    ["weather_risk", ["weather", "rain"], "Bad weather forecast", "Weather", "scheduler"],
    ["supplier_quote_received", ["supplier"], "Supplier quote received", "Inbound email", "supplier"],
    ["inbound_message", ["whatsapp message", "text message", "inbound message", "messages us"], "Inbound message", "SMS · WhatsApp", "lead_responder"],
  ];
  const hit = triggers.find(([, words]) => has(...words));
  const [triggerType, , triggerLabel, triggerSub, defaultAgent] = hit ?? ["lead_received", [], "Lead received", "Meta · Google · website", "lead_responder"];
  const agent = agentKeys.includes(defaultAgent) ? defaultAgent : (agentKeys.find((k) => k !== "supervisor") ?? null);

  const channel = has("whatsapp") ? "whatsapp" : has("email") ? "email" : has("sms", "text") ? "sms" : "preferred";
  const channelLabel = channel === "preferred" ? "Their preferred channel" : channel === "sms" ? "SMS" : channel === "whatsapp" ? "WhatsApp" : "Email";

  const nodes: WorkflowNode[] = [];
  const edges: WorkflowEdge[] = [];
  let x = 0;
  let prev: { id: string; handle?: string } | null = null;
  const add = (n: Omit<WorkflowNode, "position">, handle?: string) => {
    const node = { ...n, position: { x, y: 200 } } as WorkflowNode;
    nodes.push(node);
    if (prev)
      edges.push({
        id: `e-${prev.id}-${node.id}`,
        source: prev.id,
        target: node.id,
        ...(prev.handle ? { sourceHandle: prev.handle, label: prev.handle } : {}),
      });
    prev = { id: node.id, handle };
    x += 280;
    return node;
  };

  add({ id: "t1", type: "trigger", data: { label: triggerLabel, subtitle: triggerSub, config: { trigger_type: triggerType } } });

  const budget = p.match(/(?:over|above|more than)\s*\$?\s*([\d,.]+)\s*(k)?/);
  let falseBranch: string | null = null;
  if (budget || has("budget", "big job", "large job")) {
    const amount = budget ? parseFloat(budget[1]!.replace(/,/g, "")) * (budget[2] ? 1000 : 1) : 25000;
    add(
      {
        id: "d1",
        type: "condition",
        data: {
          label: "Big job?",
          subtitle: "Budget",
          config: { logic: "and", clauses: [{ field: "enquiry.budget_cents", op: "gte", value: Math.round(amount * 100) }] },
        },
      },
      "true",
    );
    falseBranch = "d1";
  }

  const firstMessage =
    triggerType === "missed_call"
      ? "Sorry we missed your call! This is {{workspace.name}}. How can we help?"
      : triggerType === "invoice_due"
        ? "Hi {{contact.first_name}}, a friendly reminder that invoice {{invoice.number}} has {{invoice.balance}} due. {{invoice.pay_text}}"
        : triggerType === "review_received" || triggerType === "job_completed"
          ? "Hi {{contact.first_name}}, thanks for choosing {{workspace.name}}! Would you leave us a quick review? {{workspace.review_link}}"
          : triggerType === "quote_sent"
            ? "Hi {{contact.first_name}}, just checking you got quote {{quote.number}}. Happy to answer any questions."
            : triggerType === "appointment_reminder"
              ? "Hi {{contact.first_name}}, a reminder about your {{terminology.site_visit}} on {{appointment.date}} at {{appointment.time}}."
              : "Hi {{contact.first_name}}, thanks for reaching out to {{workspace.name}}! When's a good time to chat about your project?";

  if (has("ask me", "approve", "approval", "my ok", "check with me")) {
    add(
      { id: "ap1", type: "approval", data: { label: "Ask owner", subtitle: "Needs your OK", config: { title: "OK to send this?", summary: firstMessage } } },
      "approved",
    );
  }

  add({
    id: "s1",
    type: "channel_action",
    data: { label: "Send message", subtitle: channelLabel, config: { channel, template: firstMessage, ...(agent ? { agent_key: agent } : {}) } },
  });

  const waitMatch = p.match(/(\d+)\s*(minute|min|hour|hr|day|week)s?/);
  if (waitMatch || has("follow up", "follow-up", "chase", "again")) {
    const n = waitMatch ? Number(waitMatch[1]) : 2;
    const unit = waitMatch ? waitMatch[2]! : "day";
    const code = unit.startsWith("min") ? "m" : unit.startsWith("h") ? "h" : unit.startsWith("w") ? "w" : "d";
    const word = code === "m" ? "minutes" : code === "h" ? "hours" : code === "w" ? "weeks" : "days";
    add({ id: "w1", type: "wait", data: { label: `Wait ${n} ${word}`, subtitle: "Delay", config: { duration: `${n}${code}` } } });
    add({
      id: "s2",
      type: "channel_action",
      data: {
        label: "Follow up",
        subtitle: channelLabel,
        config: { channel, template: "Hi {{contact.first_name}}, just following up. Let us know if we can help!", ...(agent ? { agent_key: agent } : {}) },
      },
    });
  }

  if (has("task", "remind me", "tell me", "notify me", "let me know")) {
    add({
      id: "k1",
      type: "crm_action",
      data: {
        label: "Task for the team",
        subtitle: "CRM",
        config: { action: "create_task", params: { title: "Follow up with {{contact.display_name}}", priority: "normal" } },
      },
    });
  }

  const handTo = ["nurture", "scheduler", "sequence", "payments", "reputation"].find(
    (k) => has(`hand to ${k}`, `hand off to ${k}`, `${k} agent`) && agentKeys.includes(k),
  );
  if (handTo) add({ id: "h1", type: "handoff", data: { label: `Hand to ${handTo}`, subtitle: "Agent", config: { agent_key: handTo } } });
  else add({ id: "x1", type: "end", data: { label: "End", config: {} } });

  if (falseBranch) {
    nodes.push({ id: "x2", type: "end", position: { x: 560, y: 380 }, data: { label: "End", config: {} } });
    edges.push({ id: `e-${falseBranch}-x2-false`, source: falseBranch, target: "x2", sourceHandle: "false", label: "false" });
  }
  if (nodes.some((n) => n.id === "ap1")) {
    nodes.push({ id: "x3", type: "end", position: { x: nodes.find((n) => n.id === "ap1")!.position.x + 280, y: 380 }, data: { label: "End", config: {} } });
    edges.push({ id: "e-ap1-x3-declined", source: "ap1", target: "x3", sourceHandle: "declined", label: "declined" });
  }

  const trimmed = prompt.trim().replace(/\s+/g, " ");
  const name = trimmed.length > 60 ? `${trimmed.slice(0, 57)}…` : trimmed || "New automation";
  return {
    name: name.charAt(0).toUpperCase() + name.slice(1),
    description: trimmed.slice(0, 300),
    ownerAgentKey: agent,
    graph: { nodes, edges, viewport: { x: 0, y: 0, zoom: 0.8 } },
  };
}
