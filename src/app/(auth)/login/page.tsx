import { resolveBranding } from "@/lib/tenant/branding";
import { getRequestBranding } from "@/lib/tenant/server";
import { BrandMark } from "@/components/shell/brand-mark";
import { LoginForm } from "./login-form";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next, error } = await searchParams;
  const { branding } = await getRequestBranding();
  const b = resolveBranding(branding);
  return (
    <main className="grid min-h-screen lg:grid-cols-2">
      <section className="sidebar-gradient hidden flex-col justify-between p-10 text-white lg:flex">
        <div className="flex items-center gap-3">
          <BrandMark branding={b} size={44} />
          <div>
            <p className="text-lg font-semibold">{b.app_name}</p>
            <p className="text-sm text-white/70">{b.app_subtitle}</p>
          </div>
        </div>
        <p className="max-w-sm text-2xl font-semibold leading-snug">Your leads, jobs and AI team in one place.</p>
        {b.show_powered_by ? (
          <a href={b.powered_by_url} className="text-xs text-white/60 hover:text-white">
            {b.powered_by_label}
          </a>
        ) : (
          <span />
        )}
      </section>
      <section className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <BrandMark branding={b} size={40} />
            <p className="text-lg font-semibold">{b.app_name}</p>
          </div>
          <h1 className="text-2xl font-semibold text-ink">Sign in</h1>
          <p className="mb-6 mt-1 text-sm text-ink-muted">Welcome back. Sign in to your control center.</p>
          {error === "no_workspace" ? (
            <p className="mb-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
              Your account isn&apos;t part of a workspace yet. Ask your admin for an invite.
            </p>
          ) : error ? (
            <p className="mb-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">That sign-in link didn&apos;t work. Try again.</p>
          ) : null}
          <LoginForm next={next} />
        </div>
      </section>
    </main>
  );
}
