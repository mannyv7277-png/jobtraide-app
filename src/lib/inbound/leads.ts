import "server-only";
import { z } from "zod";
import { normalizePhone } from "@/lib/channels/phone";
import { logActivity, logDecision } from "@/lib/supervisor/store";
import { ensureOpenEnquiry, findOrCreateContact } from "./contacts";
import { recordInbound } from "./record";

export const WebsiteLeadSchema = z
  .object({
    name: z.string().trim().max(120).optional(),
    email: z
      .email()
      .max(200)
      .optional()
      .or(z.literal("").transform(() => undefined)),
    phone: z.string().trim().max(40).optional(),
    message: z.string().trim().max(4000).optional(),
    zip: z.string().trim().max(12).optional(),
    service: z.string().trim().max(120).optional(),
    sms_consent: z.boolean().optional(),
    external_id: z.string().max(200).optional(),
  })
  .refine((v) => !!(v.email || normalizePhone(v.phone)), { message: "A phone number or email is required" });

export type WebsiteLead = z.infer<typeof WebsiteLeadSchema>;

/** Website form → contact, enquiry and thread, then the Lead Responder takes it (spec 15.6). */
export async function handleWebsiteLead(workspaceId: string, lead: WebsiteLead) {
  const phone = normalizePhone(lead.phone);
  const channel = phone ? "sms" : "email";
  const contact = await findOrCreateContact({
    workspaceId,
    phone,
    email: lead.email,
    fullName: lead.name,
    source: "website",
    channel,
    zip: lead.zip,
    smsConsent: lead.sms_consent,
  });
  const summary = lead.service ? `Website: ${lead.service}` : "Website enquiry";
  const enquiry = await ensureOpenEnquiry(workspaceId, contact.id, summary);
  const body = [lead.service && `Service: ${lead.service}`, lead.zip && `ZIP: ${lead.zip}`, lead.message].filter(Boolean).join("\n") || "Website enquiry";
  const inbound = await recordInbound({ workspaceId, contactId: contact.id, channel: "web", threadChannel: channel, body, enquiryId: enquiry.id });
  await logActivity({
    workspaceId,
    actorType: "contact",
    action: "lead.received",
    summary: `New website lead · ${contact.fullName ?? phone ?? lead.email}`,
    entityType: "enquiry",
    entityId: enquiry.id,
  });
  await logDecision({
    workspaceId,
    kind: "routed",
    title: "Gave the Lead Responder a new website lead",
    detail: `${contact.fullName ?? phone ?? lead.email}${lead.service ? ` · ${lead.service}` : ""}`,
  });
  // The caller emits lead/received (after the HTTP response, for webhooks).
  return { workspaceId, contactId: contact.id, enquiryId: enquiry.id, threadId: inbound.threadId, source: "website" };
}
