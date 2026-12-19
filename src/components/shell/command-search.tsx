"use client";
import { Command } from "cmdk";
import { Dialog as D } from "radix-ui";
import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

export interface SearchResult {
  type: string;
  id: string;
  title: string;
  subtitle?: string | null;
  href: string;
}

export function useCommandSearch() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return { open, setOpen };
}

const GROUP_LABELS: Record<string, string> = {
  contact: "Clients & contacts",
  job: "Jobs",
  quote: "Quotes",
  invoice: "Invoices",
  subcontractor: "Subcontractors",
  thread: "Inquiries",
  workflow: "Workflows",
};

export function CommandSearch({ open, setOpen }: { open: boolean; setOpen: (o: boolean) => void }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open || q.trim().length < 2) {
      setResults([]);
      return;
    }
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(q.trim())}`, { signal: ctrl.signal });
        if (res.ok) setResults((await res.json()).results);
      } catch {
        /* aborted */
      } finally {
        setLoading(false);
      }
    }, 150);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q, open]);

  const groups = results.reduce<Record<string, SearchResult[]>>((acc, r) => {
    (acc[r.type] ??= []).push(r);
    return acc;
  }, {});

  return (
    <D.Root open={open} onOpenChange={setOpen}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-50 bg-slate-950/40 backdrop-blur-[2px]" />
        <D.Content className="fixed left-1/2 top-[12vh] z-50 w-[calc(100vw-2rem)] max-w-xl -translate-x-1/2 overflow-hidden rounded-2xl bg-white shadow-2xl focus:outline-none">
          <D.Title className="sr-only">Search</D.Title>
          <D.Description className="sr-only">Search clients, jobs, quotes, invoices, subcontractors, inquiries and workflows</D.Description>
          <Command shouldFilter={false} label="Search">
            <div className="flex items-center gap-2 border-b border-slate-100 px-4">
              <Search className="size-4 text-ink-muted" />
              <Command.Input
                value={q}
                onValueChange={setQ}
                autoFocus
                placeholder="Search clients, jobs, quotes, subs…"
                className="h-12 flex-1 bg-transparent text-sm outline-none"
              />
            </div>
            <Command.List className="max-h-[60vh] overflow-y-auto p-2">
              {q.trim().length < 2 ? <p className="p-4 text-sm text-ink-muted">Type at least 2 characters.</p> : null}
              {q.trim().length >= 2 && !loading && results.length === 0 ? (
                <Command.Empty className="p-4 text-sm text-ink-muted">No results.</Command.Empty>
              ) : null}
              {Object.entries(groups).map(([type, items]) => (
                <Command.Group
                  key={type}
                  heading={GROUP_LABELS[type] ?? type}
                  className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-ink-muted"
                >
                  {items.map((r) => (
                    <Command.Item
                      key={`${r.type}-${r.id}`}
                      value={`${r.type}-${r.id}`}
                      onSelect={() => {
                        setOpen(false);
                        router.push(r.href);
                      }}
                      className="flex cursor-pointer flex-col rounded-xl px-3 py-2 text-sm data-[selected=true]:bg-slate-100"
                    >
                      <span className="font-medium text-ink">{r.title}</span>
                      {r.subtitle ? <span className="text-xs text-ink-muted">{r.subtitle}</span> : null}
                    </Command.Item>
                  ))}
                </Command.Group>
              ))}
            </Command.List>
          </Command>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
