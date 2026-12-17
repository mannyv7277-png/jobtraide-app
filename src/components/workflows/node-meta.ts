import {
  Bot,
  Brain,
  CalendarDays,
  Clock,
  Database,
  Flag,
  GitBranch,
  Hand,
  type LucideIcon,
  MessageSquare,
  ShieldCheck,
  SquarePen,
  Wrench,
  Zap,
} from "lucide-react";
import type { NodeType, WorkflowNode } from "@/lib/workflows/schema";

export interface NodeMeta {
  label: string;
  group: "Triggers" | "CRM actions" | "AI Agent" | "Logic" | "Channel actions" | "Timing" | "Finish";
  icon: LucideIcon;
  tint: string;
  defaults: { label: string; subtitle?: string; config: Record<string, unknown> };
}

/** Palette and node card look (spec 9.6). Tints are UI chrome, not tenant branding. */
export const NODE_META: Record<NodeType, NodeMeta> = {
  trigger: {
    label: "Trigger",
    group: "Triggers",
    icon: Zap,
    tint: "#F5A524",
    defaults: { label: "Lead received", subtitle: "Meta · Google · website", config: { trigger_type: "lead_received" } },
  },
  crm_action: {
    label: "CRM action",
    group: "CRM actions",
    icon: SquarePen,
    tint: "#1F5FE0",
    defaults: {
      label: "Create task",
      subtitle: "CRM",
      config: { action: "create_task", params: { title: "Follow up with {{contact.display_name}}", priority: "normal" } },
    },
  },
  ai_agent: {
    label: "AI Agent",
    group: "AI Agent",
    icon: Bot,
    tint: "#7C5CFF",
    defaults: { label: "AI Agent", subtitle: "Qualify the lead", config: { agent_key: "lead_responder", goal: "Qualify the lead", mode: "qualify" } },
  },
  sub_model: {
    label: "Model",
    group: "AI Agent",
    icon: Brain,
    tint: "#7C5CFF",
    defaults: { label: "Claude", subtitle: "Chat model", config: { tier: "fast" } },
  },
  sub_memory: { label: "Memory", group: "AI Agent", icon: Database, tint: "#7C5CFF", defaults: { label: "Lead history", subtitle: "Memory", config: {} } },
  sub_tool: {
    label: "Tool",
    group: "AI Agent",
    icon: Wrench,
    tint: "#7C5CFF",
    defaults: { label: "Calendar", subtitle: "Tool", config: { tool: "calendar" } },
  },
  condition: {
    label: "Condition",
    group: "Logic",
    icon: GitBranch,
    tint: "#12A3B5",
    defaults: {
      label: "Condition",
      subtitle: "If / else",
      config: { logic: "and", clauses: [{ field: "enquiry.budget_cents", op: "gte", value: "{{workspace.budget_threshold_cents}}" }] },
    },
  },
  approval: {
    label: "Ask owner",
    group: "Logic",
    icon: ShieldCheck,
    tint: "#EF4444",
    defaults: { label: "Ask owner", subtitle: "Needs your OK", config: { title: "OK to continue?", summary: "" } },
  },
  calendar_action: {
    label: "Calendar",
    group: "Channel actions",
    icon: CalendarDays,
    tint: "#22B573",
    defaults: { label: "Book {{terminology.site_visit}}", subtitle: "Calendar", config: { action: "offer_slots" } },
  },
  channel_action: {
    label: "Send message",
    group: "Channel actions",
    icon: MessageSquare,
    tint: "#22B573",
    defaults: { label: "Send message", subtitle: "Their preferred channel", config: { channel: "preferred", template: "Hi {{contact.first_name}}, " } },
  },
  wait: {
    label: "Wait / delay",
    group: "Timing",
    icon: Clock,
    tint: "#64748B",
    defaults: { label: "Wait 1 day", subtitle: "Delay", config: { duration: "1d" } },
  },
  handoff: {
    label: "Hand-off",
    group: "Finish",
    icon: Hand,
    tint: "#EAB308",
    defaults: { label: "Hand to Nurture", subtitle: "Agent", config: { agent_key: "nurture" } },
  },
  end: { label: "End", group: "Finish", icon: Flag, tint: "#64748B", defaults: { label: "End", config: {} } },
};

export const PALETTE_GROUPS: NodeMeta["group"][] = ["Triggers", "CRM actions", "AI Agent", "Logic", "Channel actions", "Timing", "Finish"];

/** Render label placeholders ({{budget_threshold}}, {{terminology.site_visit}}) for display only. */
export function displayText(text: string | undefined, vars: { budget_threshold: string; terminology: Record<string, string> }): string {
  if (!text) return "";
  const out = text.replace(/\{\{\s*([a-z_.]+)\s*\}\}/gi, (_, key: string, offset: number) => {
    if (key === "budget_threshold") return vars.budget_threshold;
    if (key.startsWith("terminology.")) {
      const t = vars.terminology[key.slice(12)] ?? key.slice(12).replace(/_/g, " ");
      return offset === 0 ? t : t.charAt(0).toLowerCase() + t.slice(1);
    }
    return `{{${key}}}`;
  });
  return out.charAt(0).toUpperCase() + out.slice(1);
}

let seq = 0;
export function newNodeId(type: NodeType, existing: WorkflowNode[]): string {
  const prefix = {
    trigger: "t",
    crm_action: "c",
    ai_agent: "a",
    sub_model: "m",
    sub_memory: "mm",
    sub_tool: "tl",
    condition: "d",
    approval: "ap",
    calendar_action: "cal",
    channel_action: "s",
    wait: "w",
    handoff: "h",
    end: "x",
  }[type];
  const ids = new Set(existing.map((n) => n.id));
  let id = `${prefix}${existing.length + ++seq}`;
  while (ids.has(id)) id = `${prefix}${existing.length + ++seq}`;
  return id;
}
