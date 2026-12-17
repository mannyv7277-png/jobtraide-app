import Link from "next/link";
import { Bot, Check } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/tenant/format";
import { requireWorkspace } from "@/lib/tenant/server";
import { cn } from "@/lib/utils";
import { createTask, setTaskDone } from "./actions";

const FILTERS = [
  { key: "open", label: "Open" },
  { key: "mine", label: "Mine" },
  { key: "agent", label: "Agent-created" },
  { key: "overdue", label: "Overdue" },
  { key: "done", label: "Done" },
] as const;

export default async function TasksPage({ searchParams }: { searchParams: Promise<{ filter?: string }> }) {
  const sp = await searchParams;
  const filter = FILTERS.find((f) => f.key === sp.filter)?.key ?? "open";
  const { workspace: ws, user } = await requireWorkspace();
  const supabase = await createClient();
  let q = supabase
    .from("tasks")
    .select("id, title, status, priority, due_at, created_by_agent_id, agents:created_by_agent_id(name)")
    .eq("workspace_id", ws.id)
    .order("due_at", { ascending: true, nullsFirst: false })
    .limit(200);
  if (filter === "done") q = q.eq("status", "done");
  else q = q.in("status", ["open", "in_progress"]);
  if (filter === "mine") q = q.eq("assigned_user_id", user.id);
  if (filter === "agent") q = q.not("created_by_agent_id", "is", null);
  if (filter === "overdue") q = q.lt("due_at", new Date().toISOString());
  const { data } = await q;
  const now = Date.now();

  return (
    <div>
      <PageHeader title="Tasks" description={`${data?.length ?? 0} ${filter === "done" ? "done" : "open"}`} />
      <form action={createTask} className="card mb-4 flex flex-wrap items-center gap-2 p-3">
        <Input name="title" placeholder="Add a task…" required className="min-w-48 flex-1" />
        <NativeSelect name="priority" defaultValue="normal" className="w-32">
          <option value="low">Low</option>
          <option value="normal">Normal</option>
          <option value="high">High</option>
          <option value="urgent">Urgent</option>
        </NativeSelect>
        <Input name="due_on" type="date" className="w-40" aria-label="Due date" />
        <Button type="submit">Add</Button>
      </form>
      <div className="mb-4 flex gap-2 overflow-x-auto text-sm">
        {FILTERS.map((f) => (
          <Link
            key={f.key}
            href={`/tasks?filter=${f.key}`}
            className={cn("whitespace-nowrap rounded-full bg-white px-3 py-1.5 text-ink-muted shadow-sm", f.key === filter && "bg-slate-900 text-white")}
          >
            {f.label}
          </Link>
        ))}
      </div>
      <ul className="card divide-y divide-slate-100 p-0">
        {(data ?? []).length === 0 ? <li className="p-8 text-center text-sm text-ink-muted">Nothing here.</li> : null}
        {(data ?? []).map((t) => {
          const overdue = t.due_at && t.status !== "done" && new Date(t.due_at).getTime() < now;
          const done = t.status === "done";
          return (
            <li key={t.id} className="flex items-center gap-3 px-4 py-3">
              <form action={setTaskDone.bind(null, t.id, !done)}>
                <button
                  className={cn(
                    "flex size-5 items-center justify-center rounded-md border",
                    done ? "border-brand-success bg-brand-success text-white" : "border-slate-300 hover:border-slate-500",
                  )}
                  aria-label={done ? "Mark open" : "Mark done"}
                >
                  {done ? <Check className="size-3.5" /> : null}
                </button>
              </form>
              <div className="min-w-0 flex-1">
                <p className={cn("text-sm font-medium", done && "text-ink-muted line-through")}>{t.title}</p>
                <p className="flex items-center gap-1 text-xs text-ink-muted">
                  {t.created_by_agent_id ? (
                    <>
                      <Bot className="size-3 text-brand-ai" /> {(t.agents as unknown as { name: string } | null)?.name}
                      {" · "}
                    </>
                  ) : null}
                  {t.due_at ? <span className={overdue ? "font-medium text-red-600" : ""}>Due {formatDate(t.due_at, ws)}</span> : "No due date"}
                </p>
              </div>
              {t.priority !== "normal" ? <StatusBadge status={t.priority} /> : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
