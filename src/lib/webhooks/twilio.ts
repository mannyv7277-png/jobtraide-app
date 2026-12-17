import "server-only";
import { integrationsMode } from "@/lib/channels";
import { validateTwilioSignature } from "@/lib/channels/twilio";

/** Twilio posts application/x-www-form-urlencoded. */
export async function readTwilioForm(req: Request): Promise<Record<string, string>> {
  const form = await req.formData();
  const out: Record<string, string> = {};
  for (const [k, v] of form.entries()) if (typeof v === "string") out[k] = v;
  return out;
}

/** The public URL Twilio signed: TWILIO_WEBHOOK_BASE_URL + path + query (proxies change the host). */
export function signedUrl(req: Request): string {
  const url = new URL(req.url);
  const base = process.env.TWILIO_WEBHOOK_BASE_URL;
  return base ? new URL(url.pathname + url.search, base).toString() : url.toString();
}

/**
 * Validate X-Twilio-Signature (spec 15.2). Live mode always requires it. Mock mode skips it only
 * when no auth token is configured, so local simulators and tests can post without signing.
 */
export async function verifyTwilio(req: Request): Promise<{ ok: true; params: Record<string, string> } | { ok: false; response: Response }> {
  const params = await readTwilioForm(req);
  const token = process.env.TWILIO_AUTH_TOKEN;
  if (!token) {
    if (integrationsMode() === "mock") return { ok: true, params };
    return { ok: false, response: new Response("Twilio is not configured", { status: 503 }) };
  }
  if (!validateTwilioSignature(token, req.headers.get("x-twilio-signature"), signedUrl(req), params)) {
    return { ok: false, response: new Response("Invalid signature", { status: 403 }) };
  }
  return { ok: true, params };
}

export function twiml(body = ""): Response {
  return new Response(`<?xml version="1.0" encoding="UTF-8"?><Response>${body}</Response>`, { headers: { "Content-Type": "text/xml" } });
}

export function xmlEscape(s: string): string {
  return s.replace(/[<>&'"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[c]!);
}
