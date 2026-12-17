import type { Attachment, Channel } from "@/lib/supervisor/types";

export interface OutboundMessage {
  workspaceId: string;
  to: string;
  body: string;
  subject?: string;
  attachments?: Attachment[];
  /** Our message id, passed to providers as a status-callback reference. */
  messageId?: string;
}

export interface SendResult {
  providerMessageId: string;
  status: "sent" | "queued";
}

/** Spec 15.1. */
export interface ChannelAdapter {
  channel: Channel;
  send(msg: OutboundMessage): Promise<SendResult>;
}

/** Per-workspace provider settings, read from workspaces.integrations / settings. */
export interface WorkspaceChannelConfig {
  workspaceId: string;
  twilio?: { phone_number?: string; whatsapp_sender?: string; messaging_service_sid?: string };
  email?: { from_name?: string; from_address?: string; reply_to?: string };
}
