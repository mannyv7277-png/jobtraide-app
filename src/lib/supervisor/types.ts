/**
 * Supervisor guardrail types (spec section 13). Every outbound message and state-changing action
 * started by an agent, workflow or automation is described as a GuardedAction and passed through
 * executeGuardedAction(). Nothing else may send to a customer or change money on an agent's behalf.
 */

export type Channel = "sms" | "whatsapp" | "email" | "voice" | "web" | "meta" | "google" | "internal";

export interface Attachment {
  path: string;
  mime?: string;
  name?: string;
  size?: number;
}

export interface SendMessageAction {
  type: "send_message";
  channel: Channel;
  contactId: string;
  threadId?: string;
  body: string;
  subject?: string;
  attachments?: Attachment[];
  /** Reply to something the customer just sent (may go out in quiet hours if the workspace allows it). */
  transactional?: boolean;
  /** Existing message row (queued / pending approval) to send instead of inserting a new one. */
  messageId?: string;
  metadata?: {
    /** Agent flagged the text as containing price commitments or discounts (spec 13.1 step 4). */
    money_related?: boolean;
    /** Marketing / reactivation message: SMS needs explicit consent. */
    marketing?: boolean;
    /** Missed-call text-back, shown on the KPI. */
    text_back_call_id?: string;
    /** WhatsApp approved template name (needed outside the 24h window). */
    whatsapp_template?: string;
  };
}

export type GuardedAction =
  | SendMessageAction
  | { type: "book_appointment"; contactId: string; enquiryId?: string; startsAt: string; endsAt: string; kind: string; title?: string; assigneeUserId?: string }
  | { type: "reschedule_appointment"; appointmentId: string; newStartsAt: string; reason: string }
  | { type: "apply_late_fee"; invoiceId: string; feePct: number; reason?: string }
  | { type: "apply_discount"; quoteId: string; discountPct: number; reason?: string }
  | { type: "send_quote"; quoteId: string }
  | { type: "purchase_order"; supplierQuoteId: string }
  | { type: "update_stage"; enquiryId: string; stageKey: string }
  | {
      type: "create_task";
      title: string;
      description?: string;
      priority?: "low" | "normal" | "high" | "urgent";
      dueAt?: string;
      assignedUserId?: string;
      contactId?: string;
      enquiryId?: string;
      jobId?: string;
    }
  | { type: "update_qualification"; enquiryId: string; answers: Record<string, unknown>; divisionKey?: string }
  | { type: "qualify_lead"; enquiryId: string; qualified: boolean; score: number; reason: string }
  | { type: "handoff_to_human"; reason: string; urgency: "low" | "normal" | "high"; threadId?: string; contactId?: string }
  | { type: "handoff_to_agent"; agentKey: string; contactId: string; reason: string; threadId?: string }
  | { type: "stop_sequence"; contactId: string; sequenceKey: string; reason: string }
  /** Internal: an Approval node in a workflow. Approving lets the run continue; nothing else runs. */
  | { type: "continue_workflow"; runId: string }
  | {
      type: "request_approval";
      kind: ApprovalKind;
      title: string;
      summary?: string;
      action: GuardedAction;
      followUpMessage?: FollowUpMessage;
    };

export type GuardedActionType = GuardedAction["type"];

export type ApprovalKind = "send_message" | "late_fee" | "discount" | "reschedule" | "price_change" | "purchase_order" | "refund" | "other";

export interface FollowUpMessage {
  channel: Channel;
  contactId: string;
  threadId?: string;
  body: string;
}

/** Spec 13.4. */
export interface ApprovalPayload {
  action: GuardedAction;
  follow_up_message?: FollowUpMessage | null;
}

export interface GuardContext {
  workspaceId: string;
  agentId?: string;
  runId?: string;
  dryRun?: boolean;
  /** Set ONLY when executing an already-approved approval. */
  bypassApprovalId?: string;
  /** Follow-up message of an approval whose main action already ran: approved, no second claim. */
  approvedFollowUp?: boolean;
  /** Who/what started it, for logs. */
  source?: "agent" | "workflow" | "automation" | "system";
  now?: Date;
}

export type GuardResult =
  | { outcome: "executed"; result: unknown }
  | { outcome: "queued_quiet_hours"; sendAt: string; messageId?: string }
  | { outcome: "needs_approval"; approvalId: string }
  | { outcome: "blocked"; reason: string; rule?: string }
  | { outcome: "failed"; error: string }
  | { outcome: "dry_run"; preview: DryRunPreview };

export interface DryRunPreview {
  action: GuardedAction;
  wouldBe: Exclude<GuardResult["outcome"], "dry_run" | "executed"> | "executed";
  reason?: string;
  sendAt?: string;
}

// Rules ---------------------------------------------------------------------------------------------

export interface QuietHoursConfig {
  start: string; // "21:00"
  end: string; // "08:00"
}

export interface RuleSet {
  price_talk_handoff: { enabled: boolean };
  max_unanswered: { enabled: boolean; max: number };
  quiet_hours: { enabled: boolean } & QuietHoursConfig;
  ask_discount_late_fee: { enabled: boolean };
  circuit_breaker: { enabled: boolean; threshold_pct: number; window_hours: number; min_runs: number };
  book_without_asking: { enabled: boolean; working_hours_only: boolean };
}

export type SupervisorMode = "autopilot" | "ask_before_sending" | "paused";

export interface WorkingHours {
  mode: "24_7" | "business" | "custom";
  start?: string;
  end?: string;
  days?: number[]; // 0 = Sunday
}
