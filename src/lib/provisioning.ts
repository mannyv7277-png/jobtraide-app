import { AGENT_DEFAULTS, DEFAULT_AGENT_INSTRUCTIONS } from "@/config/agents";
import { AUTOMATIONS, SUPERVISOR_RULE_DEFAULTS } from "@/config/automations";
import { getTradePreset } from "@/config/trade-presets";
import type { TradePreset } from "@/config/trade-presets/types";
import { renderTemplate, term } from "@/lib/tenant/terminology";
import { WORKFLOW_TEMPLATES } from "@/lib/workflows/templates";
import type { WorkflowGraph } from "@/lib/workflows/schema";

export interface ProvisioningOptions {
  ownerDisplayName?: string | null;
  /** Override which agents are enabled (wizard step 5). Defaults to all. */
  enabledAgents?: string[];
  /** Override the tone for all agents (wizard step 5). Defaults to the preset tone. */
  tone?: TradePreset["default_agent_tone"];
  /** Override which automations start enabled (wizard step 6). Defaults to the preset. */
  enabledAutomations?: string[];
}

export interface ProvisioningCatalog {
  divisions: TradePreset["divisions"];
  terminology: TradePreset["terminology"];
  qualification_questions: TradePreset["qualification_questions"];
  stages: { key: string; label: string; is_won: boolean; is_lost: boolean }[];
  agents: {
    key: string;
    name: string;
    description: string;
    instructions: string;
    tone: string;
    model_tier: string;
    color: string;
    icon: string;
    handoff_condition: string;
    position: number;
    enabled: boolean;
  }[];
  rules: { key: string; label: string; description: string; enabled: boolean; config: Record<string, unknown>; position: number }[];
  automations: {
    key: string;
    name: string;
    description: string;
    category: string;
    agent_key: string;
    icon: string;
    color: string;
    enabled: boolean;
    minutes_saved_per_run: number;
    position: number;
    workflow?: { name: string; description: string; trigger_type: string; trigger_config: Record<string, unknown>; graph: WorkflowGraph };
  }[];
  weather: { rules: Record<string, unknown> };
}

/** Stage keys are stored identifiers: a label's wording can change, its key must not. */
const STABLE_STAGE_KEYS: Record<string, string> = { "New inquiry": "new_enquiry" };

function stageKey(label: string): string {
  if (STABLE_STAGE_KEYS[label]) return STABLE_STAGE_KEYS[label];
  return label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
}

/** Person-noun for default agent instructions, e.g. "roofer". Falls back to "contractor". */
const TRADE_PERSON: Record<string, string> = {
  general_contracting: "builder",
  roofing: "roofer",
  landscaping: "landscaper",
  concrete_masonry: "concrete contractor",
  flooring: "flooring installer",
  hvac: "HVAC tech",
  plumbing: "plumber",
  electrical: "electrician",
  painting: "painter",
  cleaning_home_services: "cleaning company",
};

/**
 * Build the JSON passed to the SQL function provision_workspace(workspace_id, catalog).
 * Templates ({site_visit}, {owner}, {quote}) are rendered here with the preset terms.
 */
export function buildProvisioningCatalog(presetKey: string, opts: ProvisioningOptions = {}): ProvisioningCatalog {
  const preset = getTradePreset(presetKey);
  const terms = preset.terminology;
  const owner = opts.ownerDisplayName?.trim() || "the owner";
  const vars = { owner, trade_person: TRADE_PERSON[preset.key] ?? "contractor" };
  const tone = opts.tone ?? preset.default_agent_tone;
  const enabledAutomations = new Set(opts.enabledAutomations ?? preset.default_automations_on);

  const stages = preset.pipeline_stages.map((tpl) => {
    const label = tpl.replace("{site_visit}", term(terms, "site_visit"));
    const key = stageKey(tpl.replace("{site_visit}", "site_visit"));
    return { key, label, is_won: key === "won", is_lost: key === "lost" };
  });

  const agents = [
    ...AGENT_DEFAULTS.map((a, i) => ({
      key: a.key,
      name: a.name,
      description: renderTemplate(a.description, terms, vars),
      instructions: renderTemplate(DEFAULT_AGENT_INSTRUCTIONS, terms, vars),
      tone,
      model_tier: a.model_tier,
      color: a.color,
      icon: a.icon,
      handoff_condition: a.handoff_condition,
      position: i,
      enabled: opts.enabledAgents ? opts.enabledAgents.includes(a.key) : true,
    })),
    {
      key: "supervisor",
      name: "Supervisor",
      description: "Watches every agent, routes work, enforces rules and asks you when something needs a decision.",
      instructions: "",
      tone: "professional",
      model_tier: "best",
      color: "purple",
      icon: "sparkles",
      handoff_condition: "Any rule requires approval",
      position: 99,
      enabled: true,
    },
  ];

  const rules = SUPERVISOR_RULE_DEFAULTS.map((r, i) => ({
    key: r.key,
    label: renderTemplate(r.label, terms, vars),
    description: renderTemplate(r.description, terms, vars),
    enabled: true,
    config: r.config,
    position: i,
  }));

  const automations = AUTOMATIONS.map((a, i) => {
    const tpl = WORKFLOW_TEMPLATES[a.key];
    const name = renderTemplate(a.name, terms, vars);
    return {
      key: a.key,
      name,
      description: renderTemplate(a.description, terms, vars),
      category: a.category,
      agent_key: a.agent_key,
      icon: a.icon,
      color: a.color,
      enabled:
        a.default_on === "preset_weather"
          ? preset.weather_sensitive && enabledAutomations.has(a.key)
          : opts.enabledAutomations
            ? enabledAutomations.has(a.key)
            : a.default_on && enabledAutomations.has(a.key),
      minutes_saved_per_run: a.minutes_saved_per_run,
      position: i,
      ...(tpl
        ? { workflow: { name, description: tpl.description, trigger_type: tpl.trigger_type, trigger_config: tpl.trigger_config ?? {}, graph: tpl.graph } }
        : {}),
    };
  });

  return {
    divisions: preset.divisions,
    terminology: preset.terminology,
    qualification_questions: preset.qualification_questions,
    stages,
    agents,
    rules,
    automations,
    weather: { rules: (preset.weather_rules ?? {}) as Record<string, unknown> },
  };
}
