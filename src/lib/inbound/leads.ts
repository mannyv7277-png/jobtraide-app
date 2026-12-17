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

export type LeadSource = "website" | "meta" | "google";
const SOURCE_LABEL: Record<LeadSource, string> = { website: "Website", meta: "Meta lead ad", google: "Google lead form" };

/** Website form, Meta lead ad or Google lead form → contact, enquiry and thread (spec 15.6). */
export async function handleWebsiteLead(workspaceId: string, lead: WebsiteLead, source: LeadSource = "website") {
  const label = SOURCE_LABEL[source];
  const phone = normalizePhone(lead.phone);
  const channel = phone ? "sms" : "email";
  const contact = await findOrCreateContact({
    workspaceId,
    phone,
    email: lead.email,
    fullName: lead.name,
    source,
    channel,
    zip: lead.zip,
    smsConsent: lead.sms_consent,
  });
  const summary = lead.service ? `${label}: ${lead.service}` : `${label} enquiry`;
  const enquiry = await ensureOpenEnquiry(workspaceId, contact.id, summary);
  const body = [lead.service && `Service: ${lead.service}`, lead.zip && `ZIP: ${lead.zip}`, lead.message].filter(Boolean).join("\n") || `${label} enquiry`;
  const inbound = await recordInbound({ workspaceId, contactId: contact.id, channel: "web", threadChannel: channel, body, enquiryId: enquiry.id });
  await logActivity({
    workspaceId,
    actorType: "contact",
    action: "lead.received",
    summary: `New ${label.toLowerCase()} lead · ${contact.fullName ?? phone ?? lead.email}`,
    entityType: "enquiry",
    entityId: enquiry.id,
  });
  await logDecision({
    workspaceId,
    kind: "routed",
    title: `Gave the Lead Responder a new ${label.toLowerCase()} lead`,
    detail: `${contact.fullName ?? phone ?? lead.email}${lead.service ? ` · ${lead.service}` : ""}`,
  });
  // The caller emits lead/received (after the HTTP response, for webhooks).
  return { workspaceId, contactId: contact.id, enquiryId: enquiry.id, threadId: inbound.threadId, source };
}
