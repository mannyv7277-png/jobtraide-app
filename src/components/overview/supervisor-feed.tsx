"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon } from "@/components/shared/icon";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/client";
import { relativeTime } from "@/lib/tenant/format";

export interface FeedItem {
  id: string;
  title: string;
  detail: string | null;
  at: string;
  agent?: { name: string; icon: string | null; color: string };
}

/** Supervisor feed with realtime refresh on new activity / decisions. */
export function SupervisorFeed({
  workspaceId,
  items,
  agentsWorking,
  runsThisMonth,
}: {
  workspaceId: string;
  items: FeedItem[];
  agentsWorking: number;
  runsThisMonth: number;
}) {
  const router = useRouter();
  const [, setTick] = useState(0);

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`overview-feed-${workspaceId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "activity_logs", filter: `workspace_id=eq.${workspaceId}` }, () => router.refresh())
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "supervisor_decisions", filter: `workspace_id=eq.${workspaceId}` }, () =>
        router.refresh(),
      )
      .subscribe();
    const t = setInterval(() => setTick((n) => n + 1), 60_000); // keep "5m ago" fresh
    return () => {
      clearInterval(t);
      supabase.removeChannel(channel);
    };
  }, [workspaceId, router]);

  return (
    <Card className="h-full">
      <div className="flex items-start justify-between">
        <div>
          <CardTitle>Supervisor feed</CardTitle>
          <CardDescription className="mt-1">
            {agentsWorking} agents working · {runsThisMonth.toLocaleString()} runs this month
          </CardDescription>
        </div>
        <Link href="/supervisor" className="whitespace-nowrap text-sm font-medium text-brand-primary hover:underline">
          Open supervisor
        </Link>
      </div>
      <ul className="mt-4 space-y-3">
        {items.length === 0 ? <li className="text-sm text-ink-muted">Nothing yet. Agent activity shows up here live.</li> : null}
        {items.map((f) => (
          <li key={f.id} className="flex items-start gap-3">
            <span
              className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-xl"
              style={{ background: `${f.agent?.color ?? "#64748B"}1A`, color: f.agent?.color ?? "#64748B" }}
            >
              <Icon name={f.agent?.icon ?? "activity"} className="size-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium leading-snug text-ink">{f.title}</p>
              {f.detail ? <p className="truncate text-xs text-ink-muted">{f.detail}</p> : null}
            </div>
            <span className="shrink-0 text-xs text-ink-muted">{relativeTime(f.at)}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
