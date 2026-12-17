/**
 * Model configuration (spec 4.2). Code reads ANTHROPIC_MODEL_FAST / ANTHROPIC_MODEL_SMART; these
 * constants are only the fallback when the env vars are unset. Update them here when models change.
 */
export const DEFAULT_MODEL_FAST = "claude-sonnet-5-5"; // Sonnet class: agent conversation turns
export const DEFAULT_MODEL_SMART = "claude-opus-5-5"; // Opus class: Supervisor reviews, parsing, Build with AI

export type ModelTier = "fast" | "best" | "workspace_default";

export function modelFast(): string {
  return process.env.ANTHROPIC_MODEL_FAST || DEFAULT_MODEL_FAST;
}

export function modelSmart(): string {
  return process.env.ANTHROPIC_MODEL_SMART || DEFAULT_MODEL_SMART;
}

/** Agent drawer: Fast (Sonnet) | Best (Opus) | Workspace default. */
export function resolveModel(tier: ModelTier | string | null | undefined, workspaceDefault?: string | null): string {
  const t = tier === "workspace_default" || !tier ? (workspaceDefault === "best" ? "best" : "fast") : tier;
  return t === "best" ? modelSmart() : modelFast();
}

export const MODEL_TIER_OPTIONS: { value: ModelTier; label: string }[] = [
  { value: "fast", label: "Claude Sonnet (fast)" },
  { value: "best", label: "Claude Opus (best)" },
  { value: "workspace_default", label: "Workspace default" },
];

/** USD per million tokens. Unknown models are costed at Opus rates so spend is never under-reported. */
export interface ModelPrice {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

export const MODEL_PRICES: Record<string, ModelPrice> = {
  "claude-opus-5-5": { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
};

export function priceFor(model: string): ModelPrice {
  const exact = MODEL_PRICES[model];
  if (exact) return exact;
  const family = Object.keys(MODEL_PRICES).find((k) => model.startsWith(k));
  return family ? MODEL_PRICES[family]! : MODEL_PRICES["claude-opus-5-5"]!;
}
