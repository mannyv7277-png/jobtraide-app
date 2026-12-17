import { priceFor } from "./models";

export interface TokenUsage {
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
}

/** Cost in micro-dollars. $X per million tokens == X micro-dollars per token. */
export function costUsdMicros(model: string, usage: TokenUsage): number {
  const p = priceFor(model);
  const cost =
    usage.input_tokens * p.input +
    usage.output_tokens * p.output +
    (usage.cache_read_input_tokens ?? 0) * p.cacheRead +
    (usage.cache_creation_input_tokens ?? 0) * p.cacheWrite;
  return Math.round(cost);
}
