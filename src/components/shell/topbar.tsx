"use client";
import Link from "next/link";
import { Bell, LogOut, Search, Settings, Sparkles, UserRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useTransition } from "react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { signOut } from "@/app/(auth)/actions";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown";
import { relativeTime } from "@/lib/tenant/format";
import type { AppShellProps } from "./app-shell";
import { CommandSearch, useCommandSearch } from "./command-search";
import { markNotificationsRead, switchWorkspace } from "./actions";

export interface NotificationItem {
  id: string;
  title: string;
  body: string | null;
  link: string | null;
  read_at: string | null;
  created_at: string;
}

export function Topbar({
  user,
  notifications,
  counts,
  supervisorMode,
  workspaces,
  activeWorkspaceId,
  mobileMenuButton,
}: AppShellProps & { mobileMenuButton: React.ReactNode }) {
  const search = useCommandSearch();
  const router = useRouter();
  const [, startTransition] = useTransition();

  // Live bell: new notifications (flagged supplier prices, weather moves, reminders) refresh the list.
  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`notifications-${activeWorkspaceId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications", filter: `workspace_id=eq.${activeWorkspaceId}` }, (payload) => {
        const title = (payload.new as { title?: string }).title;
        if (title) toast(title);
        router.refresh();
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [activeWorkspaceId, router]);
  const unread = notifications.filter((n) => !n.read_at).length;
  const pending = counts.approvals_pending ?? 0;
  const initials = user.name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");

  return (
    <header className="sticky top-0 z-20 border-b border-slate-200/60 bg-[var(--page-bg)]/85 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-[1400px] items-center gap-2 px-4 sm:px-6">
        {mobileMenuButton}
        <button
          onClick={() => search.setOpen(true)}
          className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-full border border-slate-200 bg-white/70 px-4 text-left text-sm text-ink-muted shadow-sm hover:bg-white sm:max-w-md"
        >
          <Search className="size-4 shrink-0" />
          <span className="truncate">Search clients, jobs, quotes, subs…</span>
          <kbd className="ml-auto hidden rounded-md border border-slate-200 px-1.5 text-[10px] font-medium sm:inline">⌘K</kbd>
        </button>
        <div className="ml-auto flex items-center gap-1.5">
          <DropdownMenu>
            <DropdownMenuTrigger
              className="relative flex size-10 items-center justify-center rounded-full text-white shadow-md"
              style={{ background: "conic-gradient(from 200deg, var(--brand-primary), var(--brand-accent), var(--brand-sidebar-to), var(--brand-primary))" }}
              aria-label="Supervisor"
            >
              <Sparkles className="size-4" />
              {pending ? (
                <span className="absolute -right-0.5 -top-0.5 flex size-4 items-center justify-center rounded-full bg-brand-warning text-[9px] font-bold text-white">
                  {pending}
                </span>
              ) : null}
            </DropdownMenuTrigger>
            <DropdownMenuContent className="w-64">
              <DropdownMenuLabel>Supervisor</DropdownMenuLabel>
              <div className="px-2.5 pb-2 text-sm">
                <p>
                  Mode: <strong>{supervisorMode === "autopilot" ? "Autopilot" : supervisorMode === "paused" ? "Paused" : "Ask before sending"}</strong>
                </p>
                <p className="text-ink-muted">{pending} waiting for your OK</p>
              </div>
              <DropdownMenuItem asChild>
                <Link href="/supervisor">Open supervisor</Link>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <DropdownMenu onOpenChange={(o) => !o && unread && startTransition(() => markNotificationsRead(activeWorkspaceId))}>
            <DropdownMenuTrigger
              className="relative flex size-10 items-center justify-center rounded-full text-ink hover:bg-slate-200/60"
              aria-label="Notifications"
            >
              <Bell className="size-5" />
              {unread ? <span className="absolute right-2.5 top-2.5 size-2 rounded-full bg-brand-danger ring-2 ring-[var(--page-bg)]" /> : null}
            </DropdownMenuTrigger>
            <DropdownMenuContent className="w-80">
              <DropdownMenuLabel>Notifications</DropdownMenuLabel>
              {notifications.length === 0 ? <p className="px-2.5 py-3 text-sm text-ink-muted">You&apos;re all caught up.</p> : null}
              {notifications.map((n) => (
                <DropdownMenuItem key={n.id} asChild>
                  <Link href={n.link ?? "#"} className="flex-col items-start gap-0.5">
                    <span className="flex w-full items-center gap-2">
                      {!n.read_at ? <span className="size-1.5 shrink-0 rounded-full bg-brand-primary" /> : null}
                      <span className="flex-1 font-medium">{n.title}</span>
                      <span className="text-xs text-ink-muted">{relativeTime(n.created_at)}</span>
                    </span>
                    {n.body ? <span className="text-xs text-ink-muted">{n.body}</span> : null}
                  </Link>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          <DropdownMenu>
            <DropdownMenuTrigger className="flex items-center gap-2 rounded-full py-1 pl-1 pr-1 hover:bg-slate-200/60 sm:pr-3" aria-label="Account">
              {user.avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={user.avatarUrl} alt="" className="size-8 rounded-full object-cover" />
              ) : (
                <span className="flex size-8 items-center justify-center rounded-full bg-slate-900 text-xs font-semibold text-white">{initials}</span>
              )}
              <span className="hidden text-left sm:block">
                <span className="block text-sm font-medium leading-tight text-ink">{user.name}</span>
                <span className="block text-xs capitalize leading-tight text-ink-muted">{user.role}</span>
              </span>
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuItem asChild>
                <Link href="/settings">
                  <UserRound className="size-4" /> Profile
                </Link>
              </DropdownMenuItem>
              {workspaces.length > 1 ? (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuLabel>Switch workspace</DropdownMenuLabel>
                  {workspaces.map((w) => (
                    <DropdownMenuItem
                      key={w.id}
                      onSelect={() => startTransition(() => switchWorkspace(w.id))}
                      className={w.id === activeWorkspaceId ? "font-semibold" : ""}
                    >
                      {w.name}
                    </DropdownMenuItem>
                  ))}
                  <DropdownMenuSeparator />
                </>
              ) : null}
              <DropdownMenuItem asChild>
                <Link href="/settings">
                  <Settings className="size-4" /> Settings
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => startTransition(() => signOut())}>
                <LogOut className="size-4" /> Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      <CommandSearch {...search} />
    </header>
  );
}
