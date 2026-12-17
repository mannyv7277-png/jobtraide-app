import "server-only";
import { ensureOpenEnquiry, findOrCreateContact } from "./contacts";
import { recordInbound } from "./record";
import { db } from "@/lib/supervisor/store";

/** Inbound SMS / WhatsApp → contact (new leads get an enquiry) → stored message. */
export async function handleInboundText(input: {
  workspaceId: string;
  channel: "sms" | "whatsapp";
  from: string;
  body: string;
  providerMessageId: string;
  media?: { path: string; mime?: string }[];
}) {
  const contact = await findOrCreateContact({ workspaceId: input.workspaceId, phone: input.from, source: input.channel, channel: input.channel });
  const { data: c } = await db().from("contacts").select("type").eq("id", contact.id).maybeSingle();
  const enquiry =
    contact.created || c?.type === "lead"
      ? await ensureOpenEnquiry(input.workspaceId, contact.id, input.channel === "whatsapp" ? "WhatsApp enquiry" : "Text enquiry")
      : null;
  const r = await recordInbound({
    workspaceId: input.workspaceId,
    contactId: contact.id,
    channel: input.channel,
    body: input.body,
    providerMessageId: input.providerMessageId,
    enquiryId: enquiry?.id ?? null,
    attachments: input.media,
  });
  return { ...r, contactId: contact.id, enquiryId: enquiry?.id ?? null };
}
