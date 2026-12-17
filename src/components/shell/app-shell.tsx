"use client";
import { Dialog as D } from "radix-ui";
import { Menu } from "lucide-react";
import { useState } from "react";
import { SheetContent } from "@/components/ui/dialog";
import type { SidebarCountKey } from "@/config/nav";
import type { Branding, SupervisorMode } from "@/lib/tenant/types";
import { Sidebar } from "./sidebar";
import { Topbar, type NotificationItem } from "./topbar";

export interface AppShellProps {
  branding: Branding & { app_name: string; app_subtitle: string; show_powered_by: boolean; powered_by_label: string; powered_by_url: string };
  fieldTeamLabel: string;
  counts: Partial<Record<SidebarCountKey | "approvals_pending", number>>;
  supervisorMode: SupervisorMode;
  seats: { used: number; limit: number; plan: string };
  user: { name: string; role: string; avatarUrl: string | null };
  workspaces: { id: string; name: string }[];
  activeWorkspaceId: string;
  isPlatformAdmin: boolean;
  notifications: NotificationItem[];
  children: React.ReactNode;
}

export function AppShell(props: AppShellProps) {
  const [open, setOpen] = useState(false);
  const sidebar = <Sidebar {...props} onNavigate={() => setOpen(false)} />;
  return (
    <div className="min-h-screen lg:pl-[232px]">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-full focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-ink focus:shadow"
      >
        Skip to content
      </a>
      <aside aria-label="Main navigation" className="fixed inset-y-0 left-0 z-30 hidden w-[232px] lg:block">{sidebar}</aside>
      <D.Root open={open} onOpenChange={setOpen}>
        <SheetContent title="Navigation">{sidebar}</SheetContent>
      </D.Root>
      <Topbar
        {...props}
        mobileMenuButton={
          <button className="rounded-full p-2 text-ink hover:bg-slate-200/60 lg:hidden" onClick={() => setOpen(true)} aria-label="Open menu">
            <Menu className="size-5" />
          </button>
        }
      />
      <main id="main" tabIndex={-1} className="mx-auto max-w-[1400px] px-4 pb-12 pt-4 outline-none sm:px-6">{props.children}</main>
    </div>
  );
}
