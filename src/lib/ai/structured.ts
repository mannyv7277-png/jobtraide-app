import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { db } from "@/lib/supervisor/store";
import { anthropic, FALLBACK_BETA } from "./client";
import { modelSmart } from "./models";
import { costUsdMicros } from "./usage";

export interface StructuredInput {
  workspaceId: string;
  agentId?: string | null;
  system: string;
  prompt: string;
  /** When true the response is constrained with structured outputs (simple schemas only). */
  constrain?: boolean;
  maxTokens?: number;
}

function jsonFromText(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fenced?.[1] ?? text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
  return JSON.parse(body);
}

/**
 * One smart-model call that returns JSON validated by a zod schema (spec 4.2: parsing and Build with AI
 * use the smart model). Returns null without credentials or on a refusal; throws on invalid output so
 * callers can retry with the error.
 */
export async function smartJson<T>(schema: z.ZodType<T>, input: StructuredInput): Promise<T | null> {
  const client = anthropic();
  if (!client) return null;
  const model = modelSmart();
  const jsonSchema = { ...(z.toJSONSchema(schema) as Record<string, unknown>) };
  delete jsonSchema.$schema;
  const response = await client.beta.messages.create({
    model,
    max_tokens: input.maxTokens ?? 16000,
    system: input.system,
    messages: [{ role: "user", content: input.prompt }],
    thinking: { type: "adaptive" },
    output_config: input.constrain ? { effort: "medium", format: { type: "json_schema", schema: jsonSchema } } : { effort: "medium" },
    betas: [FALLBACK_BETA],
    fallbacks: "default",
  });
  await logUsage(input.workspaceId, input.agentId ?? null, response.model, response.usage);
  if (response.stop_reason === "refusal") return null;
  const text = response.content
    .filter((b): b is Anthropic.Beta.Messages.BetaTextBlock => b.type === "text")
    .map((b) => b.text)
    .join("");
  return schema.parse(jsonFromText(text));
}

async function logUsage(workspaceId: string, agentId: string | null, model: string, usage: Anthropic.Beta.Messages.BetaUsage) {
  await db()
    .from("ai_usage")
    .insert({
      workspace_id: workspaceId,
      agent_id: agentId,
      model,
      input_tokens: usage.input_tokens + (usage.cache_read_input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0),
      output_tokens: usage.output_tokens,
      cost_usd_micros: costUsdMicros(model, usage),
    });
}
