import { timingSafeEqual } from "node:crypto";
import { handleSupplierEmail } from "@/lib/inbound/supplier";
import { workspaceIdByInboundHash } from "@/lib/inbound/tenant";
import { claimWebhookEvent, markWebhookProcessed } from "@/lib/inbound/webhook-events";

export const runtime = "nodejs";
export const maxDuration = 60;

interface PostmarkInbound {
  MessageID?: string;
  From?: string;
  FromName?: string;
  FromFull?: { Email?: string; Name?: string };
  To?: string;
  OriginalRecipient?: string;
  MailboxHash?: string;
  Subject?: string;
  TextBody?: string;
  StrippedTextReply?: string;
  HtmlBody?: string;
  Attachments?: { Name: string; ContentType?: string }[];
}

/** Postmark sends basic auth from the webhook URL (https://user:secret@…); we check the password. */
function authorized(req: Request): boolean {
  const secret = process.env.POSTMARK_INBOUND_WEBHOOK_SECRET;
  if (!secret) return process.env.INTEGRATIONS_MODE !== "live";
  const header = req.headers.get("authorization") ?? "";
  const given = header.startsWith("Basic ") ? (Buffer.from(header.slice(6), "base64").toString().split(":")[1] ?? "") : "";
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** suppliers+{slug}@in.domain → slug, from MailboxHash or the recipient address. */
function inboundHash(m: PostmarkInbound): string | null {
  if (m.MailboxHash) return m.MailboxHash;
  const to = m.OriginalRecipient ?? m.To ?? "";
  return to.match(/\+([^@\s>]+)@/)?.[1] ?? null;
}

const stripHtml = (html: string) =>
  html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|li)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/[ \t]+/g, " ");

/** Inbound email (spec 15.3), Postmark format. */
export async function POST(req: Request) {
  if (!authorized(req)) return new Response("Unauthorized", { status: 401 });
  let m: PostmarkInbound;
  try {
    m = (await req.json()) as PostmarkInbound;
  } catch {
    return Response.json({ ok: false, error: "Body must be JSON" }, { status: 400 });
  }
  const workspaceId = await workspaceIdByInboundHash(inboundHash(m));
  // Unknown mailbox: acknowledge so Postmark doesn't retry.
  if (!workspaceId) return Response.json({ ok: true, data: { ignored: "unknown mailbox" } });
  const fromEmail = m.FromFull?.Email ?? m.From ?? "";
  if (!fromEmail) return Response.json({ ok: false, error: "No sender" }, { status: 422 });

  const eventId = await claimWebhookEvent("email.inbound", m.MessageID ? `${workspaceId}:${m.MessageID}` : null, { ...m, HtmlBody: undefined }, workspaceId);
  if (!eventId) return Response.json({ ok: true, data: { duplicate: true } });

  try {
    const result = await handleSupplierEmail(workspaceId, {
      fromEmail,
      fromName: m.FromFull?.Name ?? m.FromName ?? null,
      subject: m.Subject ?? null,
      text: m.TextBody || (m.HtmlBody ? stripHtml(m.HtmlBody) : ""),
      providerMessageId: m.MessageID ?? null,
      attachments: (m.Attachments ?? []).map((a) => ({ name: a.Name, mime: a.ContentType })),
    });
    await markWebhookProcessed(eventId);
    return Response.json({ ok: true, data: result });
  } catch (e) {
    await markWebhookProcessed(eventId, (e as Error).message);
    return Response.json({ ok: false, error: "Could not process the email" }, { status: 500 });
  }
}
