import type { CSSProperties } from "react";
import type { Branding, BrandingColors } from "./types";

export const DEFAULT_COLORS: BrandingColors = {
  sidebar_from: "#0B2A6B",
  sidebar_via: "#0E4FA8",
  sidebar_to: "#12A3B5",
  primary: "#1F5FE0",
  primary_foreground: "#FFFFFF",
  accent: "#7C5CFF",
  ai_badge: "#7C5CFF",
  success: "#22B573",
  warning: "#F5A524",
  danger: "#EF4444",
  chart_1: "#BFD3F7",
  chart_2: "#8FB4F2",
  chart_3: "#3E7BE6",
  chart_4: "#1F5FE0",
};

/** Platform defaults (shown on the login page when no tenant is resolved). */
export const DEFAULT_BRANDING: Required<Pick<Branding, "app_name" | "app_subtitle" | "radius" | "show_powered_by" | "powered_by_label" | "powered_by_url">> &
  Branding & { colors: BrandingColors } = {
  app_name: process.env.NEXT_PUBLIC_PLATFORM_NAME || "Job Traide",
  app_subtitle: "Control centre",
  logo_url: null,
  logo_mark_url: null,
  favicon_url: null,
  colors: DEFAULT_COLORS,
  font: "Inter",
  radius: "16px",
  show_powered_by: true,
  powered_by_label: "Powered by MVP Websites",
  powered_by_url: "https://mvpwebsites.com",
  login_background_url: null,
};

const HEX = /^#(?:[0-9a-fA-F]{3}){1,2}$/;
const RADIUS = /^\d{1,2}px$/;

/** Merge tenant branding over defaults, dropping anything that isn't a safe CSS value. */
export function resolveBranding(b: Branding | null | undefined): typeof DEFAULT_BRANDING {
  const colors = { ...DEFAULT_COLORS };
  for (const [k, v] of Object.entries(b?.colors ?? {})) {
    if (k in colors && typeof v === "string" && HEX.test(v)) colors[k as keyof BrandingColors] = v;
  }
  return {
    ...DEFAULT_BRANDING,
    ...Object.fromEntries(Object.entries(b ?? {}).filter(([, v]) => v !== undefined && v !== null && v !== "")),
    colors,
    radius: b?.radius && RADIUS.test(b.radius) ? b.radius : DEFAULT_BRANDING.radius,
  };
}

export function brandingToCssVars(b: Branding | null | undefined): CSSProperties {
  const r = resolveBranding(b);
  const c = r.colors;
  return {
    "--brand-sidebar-from": c.sidebar_from,
    "--brand-sidebar-via": c.sidebar_via,
    "--brand-sidebar-to": c.sidebar_to,
    "--brand-primary": c.primary,
    "--brand-primary-foreground": c.primary_foreground,
    "--brand-accent": c.accent,
    "--brand-ai-badge": c.ai_badge,
    "--brand-success": c.success,
    "--brand-warning": c.warning,
    "--brand-danger": c.danger,
    "--brand-chart-1": c.chart_1,
    "--brand-chart-2": c.chart_2,
    "--brand-chart-3": c.chart_3,
    "--brand-chart-4": c.chart_4,
    "--radius": r.radius,
  } as CSSProperties;
}

/** Two-letter mark when a tenant has no logo. */
export function initials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]!.toUpperCase())
      .join("") || "?"
  );
}
