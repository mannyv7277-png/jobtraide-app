import Link from "next/link";
import { cn } from "@/lib/utils";

export function InboxPipelineToggle({ active }: { active: "inbox" | "pipeline" }) {
  const item = (key: "inbox" | "pipeline", href: string, label: string) => (
    <Link
      href={href}
      className={cn("rounded-full px-3 py-1.5 text-sm font-medium", active === key ? "bg-slate-900 text-white" : "text-ink-muted hover:text-ink")}
    >
      {label}
    </Link>
  );
  return (
    <div className="flex rounded-full bg-white p-1 shadow-sm">
      {item("inbox", "/enquiries", "Inbox")}
      {item("pipeline", "/enquiries/pipeline", "Pipeline")}
    </div>
  );
}
