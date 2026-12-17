import { createHmac, timingSafeEqual } from "node:crypto";
import type { ChannelAdapter, SendResult, WorkspaceChannelConfig } from "./types";

/**
 * Twilio over its REST API (no SDK: one form POST, see DECISIONS.md). Account credentials are
 * platform-level env vars; each workspace has its own number / WhatsApp sender.
 */
function credentials() {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  if (!sid || !token) throw new Error("Twilio is not configured (TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN)");
  return { sid, token };
}

function statusCallbackUrl(messageId?: string) {
  const base = process.env.TWILIO_WEBHOOK_BASE_URL ?? process.env.NEXT_PUBLIC_APP_URL;
  if (!base) return undefined;
  const url = new URL("/api/webhooks/twilio/status", base);
  if (messageId) url.searchParams.set("mid", messageId);
  return url.toString();
}

async function postMessage(params: Record<string, string>): Promise<SendResult> {
  const { sid, token } = credentials();
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams(params).toString(),
  });
  const json = (await res.json().catch(() => ({}))) as { sid?: string; status?: string; message?: string; code?: number };
  if (!res.ok || !json.sid) throw new Error(`Twilio error ${json.code ?? res.status}: ${json.message ?? res.statusText}`);
  return { providerMessageId: json.sid, status: json.status === "queued" || json.status === "accepted" ? "queued" : "sent" };
}

export function twilioSmsAdapter(cfg: WorkspaceChannelConfig): ChannelAdapter {
  return {
    channel: "sms",
    async send(msg) {
      const from = cfg.twilio?.phone_number;
      const service = cfg.twilio?.messaging_service_sid ?? process.env.TWILIO_DEFAULT_MESSAGING_SERVICE_SID;
      if (!from && !service) throw new Error("No Twilio number is set for this workspace");
      const params: Record<string, string> = { To: msg.to, Body: msg.body };
      if (service) params.MessagingServiceSid = service;
      else params.From = from!;
      const cb = statusCallbackUrl(msg.messageId);
      if (cb) params.StatusCallback = cb;
      return postMessage(params);
    },
  };
}

export function twilioWhatsAppAdapter(cfg: WorkspaceChannelConfig): ChannelAdapter {
  return {
    channel: "whatsapp",
    async send(msg) {
      const from = cfg.twilio?.whatsapp_sender;
      if (!from) throw new Error("No WhatsApp sender is set for this workspace");
      const params: Record<string, string> = { To: `whatsapp:${msg.to}`, From: `whatsapp:${from.replace(/^whatsapp:/, "")}`, Body: msg.body };
      const cb = statusCallbackUrl(msg.messageId);
      if (cb) params.StatusCallback = cb;
      return postMessage(params);
    },
  };
}

/**
 * X-Twilio-Signature check: base64(HMAC-SHA1(authToken, url + sorted(key+value)...)).
 * https://www.twilio.com/docs/usage/webhooks/webhooks-security
 */
export function computeTwilioSignature(authToken: string, url: string, params: Record<string, string>): string {
  const data = Object.keys(params)
    .sort()
    .reduce((acc, key) => acc + key + params[key], url);
  return createHmac("sha1", authToken).update(Buffer.from(data, "utf-8")).digest("base64");
}

export function validateTwilioSignature(authToken: string, signature: string | null, url: string, params: Record<string, string>): boolean {
  if (!signature) return false;
  const expected = Buffer.from(computeTwilioSignature(authToken, url, params));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
}
