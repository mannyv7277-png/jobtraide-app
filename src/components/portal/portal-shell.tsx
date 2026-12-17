import { BrandMark } from "@/components/shell/brand-mark";
import { brandingToCssVars } from "@/lib/tenant/branding";
import type { PortalWorkspace } from "@/lib/portal";

/** Client-facing frame: the tenant's own name, logo and colors (from the workspaces row). */
export function PortalShell({ ws, children }: { ws: PortalWorkspace; children: React.ReactNode }) {
  const b = ws.branding;
  return (
    <div style={brandingToCssVars(b)} className="min-h-screen bg-slate-50">
      <header className="sidebar-gradient text-white">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-5 sm:px-6">
          <BrandMark branding={b} size={40} />
          <p className="text-lg font-semibold">{ws.name}</p>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-6 sm:px-6 sm:py-10">{children}</main>
      {b.show_powered_by ? (
        <footer className="pb-8 text-center text-xs text-ink-muted">
          <a href={b.powered_by_url} className="hover:text-ink">
            {b.powered_by_label}
          </a>
        </footer>
      ) : null}
    </div>
  );
}

export function PortalNotFound() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
      <div className="card max-w-sm p-6 text-center">
        <h1 className="text-lg font-semibold text-ink">Link not available</h1>
        <p className="mt-2 text-sm text-ink-muted">This link has expired or isn&apos;t valid. Contact the business that sent it for a new one.</p>
      </div>
    </main>
  );
}
