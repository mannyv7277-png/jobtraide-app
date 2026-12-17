import "server-only";
import Anthropic from "@anthropic-ai/sdk";

let client: Anthropic | null = null;

/** The Anthropic client, or null when no credentials are configured (the runtime then uses the mock agent). */
export function anthropic(): Anthropic | null {
  if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) return null;
  client ??= new Anthropic();
  return client;
}

/** Server-side refusal fallback (Sonnet 5.5 / Opus 5.5): re-runs a declined request on Anthropic's recommended model. */
export const FALLBACK_BETA = "server-side-fallback-2026-07-01" as const;
