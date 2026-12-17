/**
 * Template rendering ({{contact.first_name}}) and condition evaluation over a run's context.
 * Pure functions, shared by the executor, the builder preview and tests.
 */
import type { ConditionOp } from "./schema";

export type Ctx = Record<string, unknown>;

/** Read a dotted path ("enquiry.budget_cents") from the context. */
export function getPath(ctx: Ctx, path: string): unknown {
  let cur: unknown = ctx;
  for (const part of path.split(".")) {
    if (cur == null || typeof cur !== "object") return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

/** Replace {{path}} with values from the context. Missing values render as empty strings. */
export function renderTemplate(tpl: string, ctx: Ctx): string {
  return tpl
    .replace(/\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g, (_, path: string) => {
      const v = getPath(ctx, path);
      return v == null ? "" : String(v);
    })
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

/** A value that is entirely one {{path}} keeps its type (numbers stay numbers). */
export function resolveValue(value: unknown, ctx: Ctx): unknown {
  if (typeof value !== "string") return value;
  const whole = /^\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}$/.exec(value.trim());
  if (whole) return getPath(ctx, whole[1]!);
  return value.includes("{{") ? renderTemplate(value, ctx) : value;
}

export interface Clause {
  field: string;
  op: ConditionOp;
  value?: unknown;
}

function num(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" && v.trim() !== "" && !Number.isNaN(Number(v))) return Number(v);
  return null;
}

export function evalClause(clause: Clause, ctx: Ctx): boolean {
  const left = getPath(ctx, clause.field);
  const right = resolveValue(clause.value, ctx);
  switch (clause.op) {
    case "is_true":
      return left === true || left === "true";
    case "is_false":
      return left === false || left === "false" || left == null;
    case "exists":
      return left != null && left !== "";
    case "eq":
      return num(left) != null && num(right) != null ? num(left) === num(right) : String(left ?? "") === String(right ?? "");
    case "neq":
      return num(left) != null && num(right) != null ? num(left) !== num(right) : String(left ?? "") !== String(right ?? "");
    case "in": {
      const list = Array.isArray(right)
        ? right
        : String(right ?? "")
            .split(",")
            .map((s) => s.trim());
      return list.map(String).includes(String(left ?? ""));
    }
    case "gt":
    case "gte":
    case "lt":
    case "lte": {
      const a = num(left);
      const b = num(right);
      if (a == null || b == null) return false;
      return clause.op === "gt" ? a > b : clause.op === "gte" ? a >= b : clause.op === "lt" ? a < b : a <= b;
    }
  }
}

export function evalCondition(
  config: { logic?: "and" | "or"; clauses?: Clause[] },
  ctx: Ctx,
): { result: boolean; clauses: { field: string; op: string; value: unknown; actual: unknown; pass: boolean }[] } {
  const clauses = (config.clauses ?? []).map((c) => ({
    field: c.field,
    op: c.op,
    value: resolveValue(c.value, ctx),
    actual: getPath(ctx, c.field),
    pass: evalClause(c, ctx),
  }));
  if (!clauses.length) return { result: true, clauses };
  const result = config.logic === "or" ? clauses.some((c) => c.pass) : clauses.every((c) => c.pass);
  return { result, clauses };
}

/** "2d", "5m", "3h", "1w" → milliseconds. */
export function parseDuration(s: unknown): number | null {
  if (typeof s === "number") return s * 60_000;
  if (typeof s !== "string") return null;
  const m = /^\s*(\d+(?:\.\d+)?)\s*(m|min|h|d|w)\s*$/i.exec(s);
  if (!m) return null;
  const n = Number(m[1]);
  const unit = m[2]!.toLowerCase();
  const mult = unit.startsWith("m") ? 60_000 : unit === "h" ? 3_600_000 : unit === "d" ? 86_400_000 : 7 * 86_400_000;
  return n * mult;
}
