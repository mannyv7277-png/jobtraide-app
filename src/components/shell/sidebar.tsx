"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTransition } from "react";
import { ChevronsUpDown } from "lucide-react";
import { Icon } from "@/components/shared/icon";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown";
import { NAV } from "@/config/nav";
import { cn } from "@/lib/utils";
import type { AppShellProps } from "./app-shell";
import { BrandMark } from "./brand-mark";
import { switchWorkspace } from "./actions";

const MODE_PILL = {
  autopilot: { label: "Live", cls: "bg-emerald-400/20 text-emerald-200", dot: "bg-emerald-400" },
  ask_before_sending: { label: "Ask first", cls: "bg-amber-400/20 text-amber-100", dot: "bg-amber-400" },
  paused: { label: "Paused", cls: "bg-red-400/20 text-red-100", dot: "bg-red-400" },
} as const;

export function Sidebar({
  branding,
  fieldTeamLabel,
  counts,
  supervisorMode,
  seats,
  workspaces,
  activeWorkspaceId,
  isPlatformAdmin,
  onNavigate,
}: AppShellProps & { onNavigate?: () => void }) {
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const seatPct = seats.limit ? Math.min(100, Math.round((seats.used / seats.limit) * 100)) : 0;
  const mode = MODE_PILL[supervisorMode];
  const workspaceCard = (
    <div className="flex w-full items-center gap-3 rounded-2xl bg-white/10 p-2.5 text-left ring-1 ring-white/10">
      <BrandMark branding={branding} size={36} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-white">{branding.app_name}</p>
        <p className="truncate text-xs text-white/60">{branding.app_subtitle}</p>
      </div>
      {workspaces.length > 1 || isPlatformAdmin ? <ChevronsUpDown className="size-4 shrink-0 text-white/60" /> : null}
    </div>
  );

  return (
    <div className="sidebar-gradient flex h-full flex-col px-3 py-4 text-white">
      {workspaces.length > 1 || isPlatformAdmin ? (
        <DropdownMenu>
          <DropdownMenuTrigger className="w-full rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-white/50" disabled={pending}>
            {workspaceCard}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-60">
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
            {isPlatformAdmin ? (
              <DropdownMenuItem asChild>
                <Link href="/admin/workspaces">All workspaces (admin)</Link>
              </DropdownMenuItem>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : (
        workspaceCard
      )}

      <nav className="mt-5 flex-1 space-y-5 overflow-y-auto pr-1" aria-label="Main">
        {NAV.map((group) => (
          <div key={group.label}>
            <p className="mb-1.5 px-2.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-white/50">{group.label}</p>
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                const label = item.terminologyLabel === "field_team" ? fieldTeamLabel : item.label;
                const badge = item.badge ? counts[item.badge] : undefined;
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={onNavigate}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-sm text-white/80 transition-colors hover:bg-white/10 hover:text-white",
                        active && "bg-white/20 text-white shadow-[0_0_16px_rgba(255,255,255,0.15)]",
                      )}
                    >
                      <Icon name={item.icon} className="size-4 shrink-0" />
                      <span className="flex-1 truncate">{label}</span>
                      {item.supervisorStatus ? (
                        <span className={cn("flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-medium", mode.cls)}>
                          <span className={cn("size-1.5 rounded-full", mode.dot)} />
                          {mode.label}
                        </span>
                      ) : badge ? (
                        <span className="rounded-full bg-white/15 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums">{badge}</span>
                      ) : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="mt-4 rounded-2xl bg-white/10 p-3 ring-1 ring-white/10">
        <p className="text-xs font-medium text-white">{seats.plan}</p>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/15" role="progressbar" aria-valuenow={seats.used} aria-valuemax={seats.limit}>
          <div className="h-full rounded-full bg-white" style={{ width: `${seatPct}%` }} />
        </div>
        <p className="mt-1.5 text-xs text-white/70">
          {seats.used} of {seats.limit} seats
        </p>
        {branding.show_powered_by ? (
          <a href={branding.powered_by_url} target="_blank" rel="noreferrer" className="mt-2 block text-[10px] text-white/50 hover:text-white/80">
            {branding.powered_by_label}
          </a>
        ) : null}
      </div>
    </div>
  );
}
