import type { Channel } from "@/lib/supervisor/types";
import { mockAdapter } from "./mock";
import { resendEmailAdapter } from "./resend";
import { twilioSmsAdapter, twilioWhatsAppAdapter } from "./twilio";
import type { ChannelAdapter, WorkspaceChannelConfig } from "./types";

export type IntegrationsMode = "mock" | "live";

export function integrationsMode(): IntegrationsMode {
  return process.env.INTEGRATIONS_MODE === "live" ? "live" : "mock";
}

/** Channels a customer can be messaged on. */
export const CUSTOMER_CHANNELS: Channel[] = ["sms", "whatsapp", "email"];

/**
 * Pick the adapter for a channel (spec 15.1): mock mode never leaves the app; live mode uses the
 * workspace's provider config. Channels without a live provider yet fall back to mock.
 */
export function getAdapter(channel: Channel, cfg: WorkspaceChannelConfig): ChannelAdapter {
  if (integrationsMode() === "mock") return mockAdapter(channel);
  switch (channel) {
    case "sms":
      return twilioSmsAdapter(cfg);
    case "whatsapp":
      return twilioWhatsAppAdapter(cfg);
    case "email":
      return resendEmailAdapter(cfg);
    default:
      return mockAdapter(channel);
  }
}

/** The address an outbound message goes to on a channel. */
export function addressFor(channel: Channel, contact: { phone: string | null; email: string | null }): string | null {
  if (channel === "email") return contact.email;
  if (channel === "sms" || channel === "whatsapp" || channel === "voice") return contact.phone;
  return contact.phone ?? contact.email;
}

export type { ChannelAdapter, WorkspaceChannelConfig } from "./types";
