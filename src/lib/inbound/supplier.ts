import "server-only";
import { z } from "zod";
import { smartJson } from "@/lib/ai/structured";
import { computeVariance, parseQuoteText, type ParsedQuote, type QuoteItem } from "@/lib/integrations/supplier-parse";
import { db, loadAgentByKey, logActivity, logDecision } from "@/lib/supervisor/store";
import { fireTrigger } from "@/lib/workflows/hooks";
import { findOrCreateContact } from "./contacts";
import { recordInbound } from "./record";

export interface SupplierEmail {
  fromEmail: string;
  fromName?: string | null;
  subject?: string | null;
  text: string;
  providerMessageId?: string | null;
  attachments?: { name: string; mime?: string }[];
}

const AiQuote = z.object({
  is_quote: z.boolean(),
  job_hint: z.string().nullable(),
  items: z.array(z.object({ description: z.string(), sku: z.string().nullable(), qty: z.number(), unit: z.string().nullable(), unit_price: z.number() })),
  total: z.number().nullable(),
});

async function parseQuote(workspaceId: string, agentId: string | null, email: SupplierEmail): Promise<ParsedQuote & { isQuote: boolean }> {
  try {
    const ai = await smartJson(AiQuote, {
      workspaceId,
      agentId,
      constrain: true,
      maxTokens: 8000,
      system:
        "You read supplier emails for a contractor and extract quoted materials. Prices are in the email's currency as decimal numbers (not cents). Set is_quote false when the email has no prices. job_hint is the job or site the supplier names, if any.",
      prompt: `Subject: ${email.subject ?? ""}\nFrom: ${email.fromName ?? ""} <${email.fromEmail}>\n\n${email.text.slice(0, 20000)}`,
    });
    if (ai) {
      const items: QuoteItem[] = ai.items.map((i) => ({
        description: i.description,
        sku: i.sku,
        qty: i.qty,
        unit: i.unit,
        unit_price_cents: Math.round(i.unit_price * 100),
      }));
      return { items, total_cents: ai.total == null ? null : Math.round(ai.total * 100), isQuote: ai.is_quote && items.length > 0 };
    }
  } catch {
    // Invalid model output falls through to the deterministic parser.
  }
  const parsed = parseQuoteText(email.text);
  return { ...parsed, isQuote: parsed.items.length > 0 };
}

/** Pick the job the quote is for: a job title named in the subject or body, else this supplier's last job. */
async function matchJob(workspaceId: string, supplierId: string, email: SupplierEmail) {
  const hay = `${email.subject ?? ""}\n${email.text}`.toLowerCase();
  const { data: jobs } = await db()
    .from("jobs")
    .select("id, title, budget_materials_cents")
    .eq("workspace_id", workspaceId)
    .in("status", ["scheduled", "in_progress", "on_hold"])
    .order("created_at", { ascending: false })
    .limit(200);
  const named = (jobs ?? []).filter((j) => j.title && hay.includes(j.title.toLowerCase())).sort((a, b) => b.title.length - a.title.length)[0];
  if (named) return named;
  const { data: last } = await db()
    .from("supplier_quotes")
    .select("job_id, jobs(id, title, budget_materials_cents)")
    .eq("workspace_id", workspaceId)
    .eq("supplier_id", supplierId)
    .not("job_id", "is", null)
    .order("received_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return last?.jobs ?? null;
}

/**
 * Inbound supplier email (spec 15.3): store it on the supplier's thread, parse the quote, compare with
 * the supplier's last prices or the job's materials budget, flag over 5% and start supplier_price_watch.
 */
export async function handleSupplierEmail(workspaceId: string, email: SupplierEmail) {
  const from = email.fromEmail.trim().toLowerCase();
  const { data: supplier } = await db().from("suppliers").select("id, name").eq("workspace_id", workspaceId).ilike("email", from).limit(1).maybeSingle();
  const agent = await loadAgentByKey(workspaceId, "supplier");

  const contact = await findOrCreateContact({
    workspaceId,
    email: from,
    fullName: email.fromName ?? supplier?.name ?? null,
    source: "email",
    channel: "email",
    type: "supplier",
  });
  const body = [email.subject && `Subject: ${email.subject}`, email.text].filter(Boolean).join("\n\n");
  const inbound = await recordInbound({
    workspaceId,
    contactId: contact.id,
    channel: "email",
    body,
    providerMessageId: email.providerMessageId ?? null,
    attachments: (email.attachments ?? []).map((a) => ({ path: "", name: a.name, mime: a.mime })),
  });
  // Supplier threads are read by the Supplier Agent, never answered by the Lead Responder.
  await db()
    .from("threads")
    .update({ ai_enabled: false, assigned_agent_id: agent?.id ?? null })
    .eq("id", inbound.threadId);

  const hasQuoteAttachment = (email.attachments ?? []).some((a) => /quote|estimate|pricing/i.test(a.name));
  if (!supplier && !hasQuoteAttachment) return { messageId: inbound.messageId, supplierQuoteId: null, reason: "Not from a known supplier" };

  const parsed = await parseQuote(workspaceId, agent?.id ?? null, email);
  if (!parsed.isQuote) return { messageId: inbound.messageId, supplierQuoteId: null, reason: "No prices found" };

  const job = supplier ? await matchJob(workspaceId, supplier.id, email) : null;
  let previousItems: QuoteItem[] = [];
  if (supplier) {
    const { data: prev } = await db()
      .from("supplier_quotes")
      .select("items")
      .eq("workspace_id", workspaceId)
      .eq("supplier_id", supplier.id)
      .order("received_at", { ascending: false })
      .limit(5);
    previousItems = (prev ?? []).flatMap((p) => (Array.isArray(p.items) ? (p.items as unknown as QuoteItem[]) : []));
  }
  const budget = job?.budget_materials_cents ?? null;
  const variance = computeVariance({ quote: parsed, budgetCents: budget, previousItems });

  const { data: sq, error } = await db()
    .from("supplier_quotes")
    .insert({
      workspace_id: workspaceId,
      supplier_id: supplier?.id ?? null,
      job_id: job?.id ?? null,
      source_message_id: inbound.messageId,
      items: parsed.items as unknown as never,
      total_cents: parsed.total_cents,
      budget_cents: budget,
      variance_pct: variance.variance_pct,
      flagged: variance.flagged,
      parsed_by_agent_id: agent?.id ?? null,
    })
    .select("id")
    .single();
  if (error) throw new Error(`supplier_quotes insert failed: ${error.message}`);

  const name = supplier?.name ?? email.fromName ?? from;
  const vs = variance.basis === "previous_price" ? "their last prices" : "the materials budget";
  await logActivity({
    workspaceId,
    actorType: "agent",
    agentId: agent?.id ?? null,
    action: "supplier_quote.parsed",
    summary: `Read a quote from ${name}: ${parsed.items.length} items${variance.variance_pct != null ? `, ${variance.variance_pct}% vs ${vs}` : ""}`,
    entityType: "supplier_quote",
    entityId: sq.id,
  });
  if (variance.flagged) {
    await logDecision({
      workspaceId,
      agentId: agent?.id ?? null,
      kind: "flagged",
      title: `Flagged ${name} prices ${variance.variance_pct}% over ${vs}`,
      detail: job ? job.title : undefined,
    });
  }
  await fireTrigger(workspaceId, "supplier_quote_received", { supplierQuoteId: sq.id, jobId: job?.id, contactId: contact.id }, `supplier_quote:${sq.id}`);
  return { messageId: inbound.messageId, supplierQuoteId: sq.id, variance };
}
