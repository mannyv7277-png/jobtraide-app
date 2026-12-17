import Link from "next/link";
import { DataTable } from "@/components/shared/data-table";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/tenant/format";
import { requireWorkspace } from "@/lib/tenant/server";
import { cn } from "@/lib/utils";

const PAGE = 100;
const ACTORS = [
  ["all", "Everything"],
  ["user", "People"],
  ["agent", "Agents"],
  ["system", "System"],
  ["contact", "Customers"],
] as const;

/** Every action by people, agents and the system, filterable by who did it. */
export default async function ActivityLogPage({ searchParams }: { searchParams: Promise<{ actor?: string; agent?: string; q?: string; page?: string }> }) {
  const sp = await searchParams;
  const { workspace: ws } = await requireWorkspace();
  const supabase = await createClient();
  const actor = ACTORS.find(([k]) => k === sp.actor)?.[0] ?? "all";
  const page = Math.max(0, Number(sp.page ?? 0) || 0);
  const q = sp.q?.trim().slice(0, 80) ?? "";

  const { data: agents } = await supabase.from("agents").select("id, name").eq("workspace_id", ws.id).neq("key", "supervisor").order("position");
  let query = supabase
    .from("activity_logs")
    .select("id, actor_type, action, summary, created_at, agents:actor_agent_id(name), profiles:actor_user_id(full_name)", { count: "exact" })
    .eq("workspace_id", ws.id)
    .order("created_at", { ascending: false })
    .range(page * PAGE, page * PAGE + PAGE - 1);
  if (actor !== "all") query = query.eq("actor_type", actor);
  if (sp.agent) query = query.eq("actor_agent_id", sp.agent);
  if (q) query = query.ilike("summary", `%${q.replace(/[%_]/g, "")}%`);
  const { data, count } = await query;

  const link = (patch: Record<string, string | null>) => {
    const p = new URLSearchParams();
    const cur = { actor: actor === "all" ? null : actor, agent: sp.agent ?? null, q: q || null, page: null as string | null, ...patch };
    for (const [k, v] of Object.entries(cur)) if (v) p.set(k, v);
    const s = p.toString();
    return s ? `/activity-log?${s}` : "/activity-log";
  };

  return (
    <div>
      <PageHeader title="Activity log" description={`Every action by people, agents and the system. ${count ?? 0} entries.`} />
      <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
        {ACTORS.map(([k, label]) => (
          <Link
            key={k}
            href={link({ actor: k === "all" ? null : k })}
            className={cn("rounded-full bg-white px-3 py-1.5 text-ink-muted shadow-sm", actor === k && "bg-slate-900 text-white")}
          >
            {label}
          </Link>
        ))}
        <form action="/activity-log" className="ml-auto flex gap-2">
          {actor !== "all" ? <input type="hidden" name="actor" value={actor} /> : null}
          <select name="agent" defaultValue={sp.agent ?? ""} className="h-9 rounded-full border border-slate-200 bg-white px-3 text-sm" aria-label="Agent">
            <option value="">All agents</option>
            {(agents ?? []).map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
          <input
            name="q"
            defaultValue={q}
            placeholder="Search"
            className="h-9 w-40 rounded-full border border-slate-200 bg-white px-3 text-sm"
            aria-label="Search"
          />
          <button className="h-9 rounded-full bg-slate-900 px-4 text-sm font-medium text-white">Filter</button>
        </form>
      </div>
      <DataTable
        rows={data ?? []}
        rowKey={(r) => r.id}
        columns={[
          { header: "When", cell: (r) => <span className="whitespace-nowrap text-ink-muted">{formatDateTime(r.created_at, ws)}</span> },
          {
            header: "Who",
            cell: (r) => (
              <Badge variant={r.actor_type === "agent" ? "ai" : r.actor_type === "user" ? "brand" : "default"}>
                {(r.agents as unknown as { name: string } | null)?.name ??
                  (r.profiles as unknown as { full_name: string } | null)?.full_name ??
                  (r.actor_type === "contact" ? "Customer" : r.actor_type === "system" ? "System" : r.actor_type)}
              </Badge>
            ),
          },
          { header: "What happened", cell: (r) => r.summary },
          { header: "Action", cell: (r) => <code className="text-xs text-ink-muted">{r.action}</code>, hideOnMobile: true },
        ]}
      />
      <div className="mt-4 flex justify-between text-sm">
        {page > 0 ? (
          <Link href={link({ page: String(page - 1) })} className="text-brand-primary hover:underline">
            Newer
          </Link>
        ) : (
          <span />
        )}
        {(count ?? 0) > (page + 1) * PAGE ? (
          <Link href={link({ page: String(page + 1) })} className="text-brand-primary hover:underline">
            Older
          </Link>
        ) : null}
      </div>
    </div>
  );
}
