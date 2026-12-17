import { randomUUID } from "node:crypto";
import type { Channel } from "@/lib/supervisor/types";
import type { ChannelAdapter, OutboundMessage, SendResult } from "./types";

export interface MockSent extends OutboundMessage {
  channel: Channel;
  providerMessageId: string;
  at: string;
}

const g = globalThis as unknown as { __mockOutbox?: MockSent[] };

/** Messages "sent" in mock mode during this process (dev + tests). */
export function mockOutbox(): MockSent[] {
  g.__mockOutbox ??= [];
  return g.__mockOutbox;
}

export function clearMockOutbox() {
  mockOutbox().length = 0;
}

/** INTEGRATIONS_MODE=mock: nothing leaves the app; the message is marked sent with a mock id. */
export function mockAdapter(channel: Channel): ChannelAdapter {
  return {
    channel,
    async send(msg): Promise<SendResult> {
      const providerMessageId = `mock_${randomUUID()}`;
      const outbox = mockOutbox();
      outbox.push({ ...msg, channel, providerMessageId, at: new Date().toISOString() });
      if (outbox.length > 500) outbox.splice(0, outbox.length - 500);
      return { providerMessageId, status: "sent" };
    },
  };
}
