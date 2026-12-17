import { initials } from "@/lib/tenant/branding";
import type { Branding } from "@/lib/tenant/types";

/** Logo mark in a rounded square, or initials on the brand color when there's no logo. */
export function BrandMark({ branding, size = 36 }: { branding: Branding & { app_name?: string }; size?: number }) {
  const src = branding.logo_mark_url || branding.logo_url;
  if (src) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt="" width={size} height={size} className="shrink-0 rounded-xl bg-white/10 object-contain" style={{ width: size, height: size }} />;
  }
  return (
    <span
      className="flex shrink-0 items-center justify-center rounded-xl bg-white/15 font-semibold text-white ring-1 ring-white/20"
      style={{ width: size, height: size, fontSize: size * 0.36, background: "linear-gradient(135deg, var(--brand-primary), var(--brand-accent))" }}
      aria-hidden
    >
      {initials(branding.app_name ?? "")}
    </span>
  );
}
