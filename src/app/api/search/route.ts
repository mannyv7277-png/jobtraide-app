import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "@/lib/tenant/server";
import type { SearchResult } from "@/components/shell/command-search";

const Query = z.object({ q: z.string().trim().min(2).max(80) });

/** ⌘K search across the active workspace. RLS scopes every query to the user's memberships. */
export async function GET(request: NextRequest) {
  const parsed = Query.safeParse({ q: request.nextUrl.searchParams.get("q") ?? "" });
  if (!parsed.success) return NextResponse.json({ results: [] });
  const session = await getSession();
  if (!session?.workspace) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const ws = session.workspace.id;
  // Escape LIKE wildcards and PostgREST filter syntax characters.
  const term = parsed.data.q.replace(/[%_\\]/g, (c) => `\\${c}`).replace(/[,()]/g, " ");
  const like = `%${term}%`;
  const supabase = await createClient();

  const [contacts, jobs, quotes, invoices, subs, threads, workflows] = await Promise.all([
    supabase
      .from("contacts")
      .select("id, full_name, company_name, email, phone, type")
      .eq("workspace_id", ws)
      .or(`full_name.ilike.${like},company_name.ilike.${like},email.ilike.${like},phone.ilike.${like}`)
      .limit(6),
    supabase.from("jobs").select("id, title, contact_id, contacts(full_name)").eq("workspace_id", ws).ilike("title", like).limit(5),
    supabase.from("quotes").select("id, number, status, contacts(full_name)").eq("workspace_id", ws).ilike("number", like).limit(5),
    supabase.from("invoices").select("id, number, status, contacts(full_name)").eq("workspace_id", ws).ilike("number", like).limit(5),
    supabase.from("subcontractors").select("id, company_name, trade").eq("workspace_id", ws).ilike("company_name", like).limit(5),
    supabase
      .from("threads")
      .select("id, subject, last_message_preview, contacts!inner(full_name)")
      .eq("workspace_id", ws)
      .ilike("contacts.full_name", like)
      .limit(5),
    supabase.from("workflows").select("id, name, status").eq("workspace_id", ws).ilike("name", like).limit(5),
  ]);

  const name = (c: unknown) => (c as { full_name?: string } | null)?.full_name ?? null;
  const results: SearchResult[] = [
    ...(contacts.data ?? []).map((c) => ({
      type: "contact",
      id: c.id,
      title: c.full_name || c.company_name || c.email || "Contact",
      subtitle: [c.type, c.phone].filter(Boolean).join(" · "),
      href: `/clients/${c.id}`,
    })),
    ...(jobs.data ?? []).map((j) => ({ type: "job", id: j.id, title: j.title, subtitle: name(j.contacts), href: `/clients/${j.contact_id}` })),
    ...(quotes.data ?? []).map((q) => ({
      type: "quote",
      id: q.id,
      title: q.number,
      subtitle: [name(q.contacts), q.status].filter(Boolean).join(" · "),
      href: `/quote-review`,
    })),
    ...(invoices.data ?? []).map((i) => ({
      type: "invoice",
      id: i.id,
      title: i.number,
      subtitle: [name(i.contacts), i.status].filter(Boolean).join(" · "),
      href: `/invoices`,
    })),
    ...(subs.data ?? []).map((s) => ({ type: "subcontractor", id: s.id, title: s.company_name, subtitle: s.trade, href: `/field-team` })),
    ...(threads.data ?? []).map((t) => ({
      type: "thread",
      id: t.id,
      title: name(t.contacts) ?? "Enquiry",
      subtitle: t.last_message_preview,
      href: `/enquiries?thread=${t.id}`,
    })),
    ...(workflows.data ?? []).map((w) => ({ type: "workflow", id: w.id, title: w.name, subtitle: w.status, href: `/workflows` })),
  ];
  return NextResponse.json({ results });
}
