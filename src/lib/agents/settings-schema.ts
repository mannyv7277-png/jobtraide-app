import { z } from "zod";

export const WorkingHoursSchema = z.object({
  mode: z.enum(["24_7", "business", "custom"]),
  start: z
    .string()
    .regex(/^\d{1,2}:\d{2}$/)
    .optional(),
  end: z
    .string()
    .regex(/^\d{1,2}:\d{2}$/)
    .optional(),
  days: z.array(z.number().int().min(0).max(6)).optional(),
});

export const AgentSettingsSchema = z.object({
  name: z.string().trim().min(1).max(60),
  description: z.string().trim().max(500).nullable().optional(),
  instructions: z.string().trim().max(4000).nullable().optional(),
  tone: z.enum(["friendly_local", "professional", "warm_casual", "concise_direct"]),
  model_tier: z.enum(["fast", "best", "workspace_default"]),
  channels: z.object({ whatsapp: z.boolean(), sms: z.boolean(), email: z.boolean(), voice: z.boolean() }),
  handoff_condition: z.string().trim().max(200).nullable().optional(),
  max_unanswered_messages: z.number().int().min(1).max(10),
  working_hours: WorkingHoursSchema,
});

export type AgentSettings = z.infer<typeof AgentSettingsSchema>;
