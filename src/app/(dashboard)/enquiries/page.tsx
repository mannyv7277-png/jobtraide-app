import { agentColor } from "@/config/agents";
import { Inbox, type InboxData } from "@/components/inbox/inbox";
import { InboxPipelineToggle } from "@/components/inbox/view-toggle";
import { PageHeader } from "@/components/shared/page-header";
import { integrationsMode } from "@/lib/channels";
import { createClient } from "@/lib/supabase/server";
import { db } from "@/lib/supervisor/store";
import { canManage, requireWorkspace } from "@/lib/tenant/server";
import { term } from "@/lib/tenant/terminology";

type Filter = "all" | "unread" | "needs_human" | "ai";
const CHANNELS = ["sms", "whatsapp", "email", "voice", "web", "meta", "google"] as const;

/** Screen 7: the 3-column unified inbox. Reads go through RLS (user client). */
export default async function EnquiriesInboxPage({ searchParams }: { searchParams: Promise<{ t?: string; f?: string; ch?: string; q?: string }> }) {
  const sp = await searchParams;
  const session = await requireWorkspace();
  const ws = session.workspace;
  const supabase = await createClient();
  const filter: Filter = (["unread", "needs_human", "ai"] as const).find((f) => f === sp.f) ?? "all";
  const channel = CHANNELS.find((c) => c === sp.ch) ?? null;
  const search = sp.q?.trim().slice(0, 60) ?? "";

  let tq = supabase
    .from("threads")
    .select(
      "id, channel, status_label, ai_enabled, needs_human, unread_count, last_message_at, last_message_preview, contact_id, contacts!inner(full_name, phone, email)",
    )
    .eq("workspace_id", ws.id)
    .neq("channel", "internal")
    .order("last_message_at", { ascending: false, nullsFirst: false })
    .limit(100);
  if (filter === "unread") tq = tq.gt("unread_count", 0);
  if (filter === "needs_human") tq = tq.or("needs_human.eq.true,ai_enabled.eq.false");
  if (filter === "ai") tq = tq.eq("ai_enabled", true);
  if (channel) tq = tq.eq("channel", channel);
  if (search) tq = tq.ilike("contacts.full_name", `%${search.replace(/[%_]/g, "")}%`);
  const { data: threadRows } = await tq;

  const threads = (threadRows ?? []).map((t) => {
    const c = t.contacts as unknown as { full_name: string | null; phone: string | null; email: string | null };
    return {
      id: t.id,
      name: c.full_name || c.phone || c.email || "Unknown",
      channel: t.channel,
      preview: t.last_message_preview ?? "",
      at: t.last_message_at,
      unread: t.unread_count,
      statusLabel: t.status_label,
      aiEnabled: t.ai_enabled,
      needsHuman: t.needs_human,
    };
  });

  const selectedId = threads.find((t) => t.id === sp.t)?.id ?? sp.t ?? threads[0]?.id ?? null;
  let selected: InboxData["selected"] = null;

  if (selectedId) {
    const { data: thread } = await supabase
      .from("threads")
      .select("id, channel, status_label, ai_enabled, needs_human, contact_id, enquiry_id, assigned_agent_id, takeover_by_user_id, unread_count")
      .eq("workspace_id", ws.id)
      .eq("id", selectedId)
      .maybeSingle();
    if (thread) {
      if (thread.unread_count > 0) await db().from("threads").update({ unread_count: 0 }).eq("workspace_id", ws.id).eq("id", thread.id);
      const [{ data: messages }, { data: contact }, { data: agents }, { data: members }, { data: stages }, { data: appts }, { data: quotes }, { data: jobs }] =
        await Promise.all([
          supabase
            .from("messages")
            .select("id, direction, channel, status, body, sent_by_agent_id, sent_by_user_id, approval_id, scheduled_for, error, created_at")
            .eq("workspace_id", ws.id)
            .eq("thread_id", thread.id)
            .neq("status", "cancelled")
            .order("created_at", { ascending: true })
            .limit(300),
          supabase
            .from("contacts")
            .select("id, full_name, phone, email, address_line1, city, zip, source, sms_consent, sms_opted_out_at, email_opted_out_at, do_not_contact, custom")
            .eq("workspace_id", ws.id)
            .eq("id", thread.contact_id)
            .maybeSingle(),
          supabase.from("agents").select("id, name, color, icon").eq("workspace_id", ws.id),
          supabase.from("workspace_members").select("user_id, display_name").eq("workspace_id", ws.id),
          supabase.from("pipeline_stages").select("key, label, position").eq("workspace_id", ws.id).order("position"),
          supabase
            .from("appointments")
            .select("id, title, starts_at, status")
            .eq("workspace_id", ws.id)
            .eq("contact_id", thread.contact_id)
            .order("starts_at", { ascending: false })
            .limit(5),
          supabase.from("quotes").select("id, number, status, total_cents").eq("workspace_id", ws.id).eq("contact_id", thread.contact_id).limit(5),
          supabase.from("jobs").select("id, title, status").eq("workspace_id", ws.id).eq("contact_id", thread.contact_id).limit(5),
        ]);
      const { data: enquiry } = thread.enquiry_id
        ? await supabase
            .from("enquiries")
            .select("id, division_key, estimated_value_cents, qualification, qualified, in_service_area, pipeline_stages(key)")
            .eq("workspace_id", ws.id)
            .eq("id", thread.enquiry_id)
            .maybeSingle()
        : { data: null };
      const agentById = new Map((agents ?? []).map((a) => [a.id, a]));
      const memberById = new Map((members ?? []).map((m) => [m.user_id, m.display_name]));
      const questions = new Map((ws.qualification_questions ?? []).map((q) => [q.key, q.prompt]));
      const answers = Object.entries((enquiry?.qualification as Record<string, unknown>) ?? {})
        .filter(([k, v]) => !k.startsWith("_") && v !== null && v !== "")
        .map(([k, v]) => ({ key: k, label: questions.get(k) ?? k.replace(/_/g, " "), value: String(v) }));
      const assigned = thread.assigned_agent_id ? agentById.get(thread.assigned_agent_id) : null;

      selected = {
        thread: {
          id: thread.id,
          channel: thread.channel,
          statusLabel: thread.status_label,
          aiEnabled: thread.ai_enabled,
          needsHuman: thread.needs_human,
          takeoverBy: thread.takeover_by_user_id ? (memberById.get(thread.takeover_by_user_id) ?? "A teammate") : null,
          agent: assigned ? { name: assigned.name, color: agentColor(assigned.color), icon: assigned.icon } : null,
        },
        messages: (messages ?? []).map((m) => {
          const a = m.sent_by_agent_id ? agentById.get(m.sent_by_agent_id) : null;
          return {
            id: m.id,
            direction: m.direction,
            channel: m.channel,
            status: m.status,
            body: m.body ?? "",
            at: m.created_at,
            approvalId: m.approval_id,
            scheduledFor: m.scheduled_for,
            error: m.error,
            agent: a ? { name: a.name, color: agentColor(a.color) } : null,
            user: m.sent_by_user_id ? (memberById.get(m.sent_by_user_id) ?? "Team") : null,
          };
        }),
        contact: contact
          ? {
              id: contact.id,
              name: contact.full_name,
              phone: contact.phone,
              email: contact.email,
              address: [contact.address_line1, contact.city, contact.zip].filter(Boolean).join(", ") || null,
              source: contact.source,
              smsConsent: contact.sms_consent,
              smsOptedOut: !!contact.sms_opted_out_at,
              emailOptedOut: !!contact.email_opted_out_at,
              doNotContact: contact.do_not_contact,
            }
          : null,
        enquiry: enquiry
          ? {
              id: enquiry.id,
              stageKey: (enquiry.pipeline_stages as { key: string } | null)?.key ?? null,
              division: ws.divisions.find((d) => d.key === enquiry.division_key)?.label ?? null,
              valueCents: enquiry.estimated_value_cents,
              qualified: enquiry.qualified,
              inServiceArea: enquiry.in_service_area,
              answers,
            }
          : null,
        stages: (stages ?? []).map((s) => ({ key: s.key, label: s.label })),
        appointments: (appts ?? []).map((a) => ({ id: a.id, title: a.title, startsAt: a.starts_at, status: a.status })),
        quotes: (quotes ?? []).map((q) => ({ id: q.id, number: q.number, status: q.status, totalCents: q.total_cents })),
        jobs: (jobs ?? []).map((j) => ({ id: j.id, title: j.title, status: j.status })),
      };
    }
  }

  const data: InboxData = {
    workspaceId: ws.id,
    fmt: { currency: ws.currency, locale: ws.locale, timezone: ws.timezone },
    siteVisit: term(ws.terminology, "site_visit"),
    canApprove: canManage(session.role),
    canSend: ["owner", "admin", "office"].includes(session.role),
    mockMode: integrationsMode() === "mock",
    supervisorMode: ws.supervisor_mode,
    filter,
    channel,
    search,
    threads,
    selected,
  };

  return (
    <div>
      <PageHeader
        title="Enquiries"
        description="Every conversation in one place. The AI answers; you can take over any time."
        actions={<InboxPipelineToggle active="inbox" />}
      />
      <Inbox data={data} />
    </div>
  );
}
