import { z } from "zod";
import { AGENT_DEFAULTS, TONE_OPTIONS } from "@/config/agents";
import { AUTOMATIONS } from "@/config/automations";
import { TRADE_PRESETS } from "@/config/trade-presets";

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);

export const NewWorkspaceSchema = z.object({
  name: z.string().trim().min(2).max(120),
  slug: z.string().regex(/^[a-z0-9-]{3,40}$/, "Slug: 3-40 lowercase letters, numbers or dashes"),
  trade_preset: z.enum(Object.keys(TRADE_PRESETS) as [string, ...string[]]),
  owner_name: z.string().trim().min(1).max(120),
  owner_email: z.email(),
  branding: z.object({
    app_subtitle: z.string().trim().max(60),
    logo_mark_url: z.url().optional().or(z.literal("")),
    sidebar_from: hex,
    sidebar_via: hex,
    sidebar_to: hex,
    primary: hex,
    accent: hex,
  }),
  currency: z.string().regex(/^[A-Z]{3}$/),
  timezone: z.string().min(3),
  center_zip: z
    .string()
    .regex(/^\d{5}$/)
    .optional()
    .or(z.literal("")),
  radius_miles: z.number().int().min(1).max(500),
  divisions: z
    .array(z.object({ key: z.string(), label: z.string().trim().min(1).max(60), color: z.string().optional(), weather_sensitive: z.boolean().optional() }))
    .min(1),
  terminology: z.object({
    site_visit: z.string().min(1),
    job: z.string().min(1),
    field_team: z.string().min(1),
    quote: z.string().min(1),
    customer: z.string().min(1),
  }),
  enabled_agents: z.array(z.enum(AGENT_DEFAULTS.map((a) => a.key) as [string, ...string[]])),
  tone: z.enum(TONE_OPTIONS.map((t) => t.key) as [string, ...string[]]),
  enabled_automations: z.array(z.enum(AUTOMATIONS.map((a) => a.key) as [string, ...string[]])),
  seat_limit: z.number().int().min(1).max(500),
});

export type NewWorkspaceInput = z.input<typeof NewWorkspaceSchema>;
