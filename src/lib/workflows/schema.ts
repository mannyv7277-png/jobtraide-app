import { z } from "zod";

/** Spec 14.1 — the React Flow graph stored in workflows.graph_json / published_graph_json. */
export const NODE_TYPES = [
  "trigger",
  "crm_action",
  "ai_agent",
  "sub_model",
  "sub_memory",
  "sub_tool",
  "condition",
  "calendar_action",
  "channel_action",
  "handoff",
  "wait",
  "approval",
  "end",
] as const;
export const NodeType = z.enum(NODE_TYPES);
export type NodeType = z.infer<typeof NodeType>;

export const SUB_NODE_TYPES: ReadonlySet<NodeType> = new Set(["sub_model", "sub_memory", "sub_tool"]);

export const WorkflowNode = z.object({
  id: z.string().min(1),
  type: NodeType,
  position: z.object({ x: z.number(), y: z.number() }),
  data: z.object({
    label: z.string(),
    subtitle: z.string().optional(),
    config: z.record(z.string(), z.unknown()).default({}),
  }),
});
export type WorkflowNode = z.infer<typeof WorkflowNode>;

export const WorkflowEdge = z.object({
  id: z.string().min(1),
  source: z.string(),
  target: z.string(),
  // "out" | "true" | "false" | "approved" | "declined" | "model" | "memory" | "tool"
  sourceHandle: z.string().nullish(),
  targetHandle: z.string().nullish(),
  label: z.string().optional(),
});
export type WorkflowEdge = z.infer<typeof WorkflowEdge>;

export const WorkflowGraph = z.object({
  nodes: z.array(WorkflowNode),
  edges: z.array(WorkflowEdge),
  viewport: z.object({ x: z.number(), y: z.number(), zoom: z.number() }).default({ x: 0, y: 0, zoom: 1 }),
});
export type WorkflowGraph = z.infer<typeof WorkflowGraph>;

/** Triggers a workflow can start from (workflows.trigger_type). */
export const TRIGGER_TYPES = {
  lead_received: "Lead received",
  missed_call: "Missed call",
  inbound_message: "Inbound message",
  lead_reactivation: "Quiet lead (weekly check)",
  nurture_started: "Lead handed to nurture",
  quote_sent: "Quote sent",
  quote_lost: "Quote declined or expired",
  quote_in_review: "Quote submitted for review",
  appointment_reminder: "Appointment coming up",
  weather_risk: "Bad weather forecast",
  job_update: "Job update (end of day)",
  sub_insurance_expiring: "Sub insurance or license expiring",
  invoice_due: "Invoice due or overdue",
  supplier_quote_received: "Supplier quote received",
  payment_recorded: "Payment recorded",
  job_completed: "Job completed",
  review_received: "New review",
  manual: "Manual",
} as const;
export type TriggerType = keyof typeof TRIGGER_TYPES;
export const TRIGGER_TYPE_KEYS = Object.keys(TRIGGER_TYPES) as TriggerType[];

export const CRM_ACTIONS = [
  "create_contact",
  "create_enquiry",
  "set_stage",
  "add_tag",
  "create_task",
  "notify",
  "assign_agent",
  "propose_late_fee",
  "mark_sent",
] as const;
export type CrmAction = (typeof CRM_ACTIONS)[number];

export const CONDITION_OPS = ["gt", "gte", "lt", "lte", "eq", "neq", "in", "is_true", "is_false", "exists"] as const;
export type ConditionOp = (typeof CONDITION_OPS)[number];

/** Edge handles that carry the main flow out of a node. */
export function outHandles(type: NodeType): string[] {
  switch (type) {
    case "condition":
      return ["true", "false"];
    case "approval":
      return ["approved", "declined"];
    case "handoff":
    case "end":
    case "sub_model":
    case "sub_memory":
    case "sub_tool":
      return [];
    default:
      return ["out"];
  }
}
