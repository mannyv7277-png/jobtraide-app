/** Pure supplier-quote helpers (spec 15.3 / automation 14). No I/O so they are unit-tested directly. */

export interface QuoteItem {
  description: string;
  qty: number;
  unit: string | null;
  unit_price_cents: number;
  sku?: string | null;
}

export interface ParsedQuote {
  items: QuoteItem[];
  total_cents: number | null;
}

const cents = (s: string) => Math.round(parseFloat(s.replace(/[,\s]/g, "")) * 100);

const LINE =
  /^\s*(?:[-*•]\s*)?(\d+(?:\.\d+)?)\s*(?:x|×|pcs?\.?|ea\.?)?\s+(.+?)\s*(?:@|at)\s*[^\d\s]?\s*([\d,]+(?:\.\d{1,2})?)\s*(?:\/\s*|per\s+|ea\.?\s*)?([a-z]{1,6})?\b/i;
const TABLE = /^\s*(.+?)\s*[|\t]\s*(\d+(?:\.\d+)?)\s*[|\t]\s*([a-z]{1,6})?\s*[|\t]?\s*[^\d\s|]?\s*([\d,]+(?:\.\d{1,2})?)\s*\|?\s*$/i;
const TOTAL = /^\s*(?:grand\s+)?total(?:\s+due)?\s*[:=-]?\s*[^\d\s]?\s*([\d,]+(?:\.\d{1,2})?)/im;

/**
 * Deterministic parser used in mock mode and as a fallback: "12 x 2x6x12 SPF @ $8.45 ea",
 * "Joist hangers | 40 | ea | 1.85" and a "Total: $1,234.56" line.
 */
export function parseQuoteText(text: string): ParsedQuote {
  const items: QuoteItem[] = [];
  for (const raw of text.split(/\r?\n/)) {
    if (/^\s*(sub)?total/i.test(raw)) continue;
    const m = raw.match(LINE);
    if (m) {
      items.push({ qty: parseFloat(m[1]!), description: m[2]!.trim(), unit_price_cents: cents(m[3]!), unit: m[4]?.toLowerCase() ?? null });
      continue;
    }
    const t = raw.match(TABLE);
    if (t && !/^\s*(item|description)\b/i.test(t[1]!)) {
      items.push({ description: t[1]!.trim(), qty: parseFloat(t[2]!), unit: t[3]?.toLowerCase() ?? null, unit_price_cents: cents(t[4]!) });
    }
  }
  const total = text.match(TOTAL);
  const sum = items.reduce((s, i) => s + Math.round(i.qty * i.unit_price_cents), 0);
  return { items, total_cents: total ? cents(total[1]!) : items.length ? sum : null };
}

export interface VarianceResult {
  variance_pct: number | null;
  basis: "previous_price" | "budget" | null;
  flagged: boolean;
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/**
 * Variance vs the supplier's previous prices for the same items when there are any, else vs the job's
 * materials budget. Flags anything over the threshold (5% by default).
 */
export function computeVariance(input: { quote: ParsedQuote; budgetCents: number | null; previousItems: QuoteItem[]; thresholdPct?: number }): VarianceResult {
  const threshold = input.thresholdPct ?? 5;
  const prev = new Map(input.previousItems.map((i) => [norm(i.description), i.unit_price_cents]));
  let oldSum = 0;
  let newSum = 0;
  for (const item of input.quote.items) {
    const before = prev.get(norm(item.description));
    if (before == null || before <= 0) continue;
    oldSum += before * item.qty;
    newSum += item.unit_price_cents * item.qty;
  }
  let variance: number | null = null;
  let basis: VarianceResult["basis"] = null;
  if (oldSum > 0) {
    variance = ((newSum - oldSum) / oldSum) * 100;
    basis = "previous_price";
  } else if (input.budgetCents && input.budgetCents > 0 && input.quote.total_cents != null) {
    variance = ((input.quote.total_cents - input.budgetCents) / input.budgetCents) * 100;
    basis = "budget";
  }
  const rounded = variance == null ? null : Math.round(variance * 100) / 100;
  return { variance_pct: rounded, basis, flagged: rounded != null && rounded > threshold };
}
