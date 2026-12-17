"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "/settings", label: "Company & locale" },
  { href: "/settings/branding", label: "Branding" },
  { href: "/settings/divisions", label: "Divisions & terminology" },
  { href: "/settings/domains", label: "Domains" },
  { href: "/settings/team", label: "Team & seats" },
  { href: "/settings/supervisor-rules", label: "Supervisor rules" },
];

export function SettingsNav() {
  const path = usePathname();
  return (
    <nav className="flex gap-2 overflow-x-auto pb-1 text-sm">
      {TABS.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          className={cn("whitespace-nowrap rounded-full bg-white px-3 py-1.5 text-ink-muted shadow-sm", path === t.href && "bg-slate-900 text-white")}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
