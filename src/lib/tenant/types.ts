import type { Division, QualificationQuestion, Terminology } from "@/config/trade-presets/types";

export type MemberRole = "owner" | "admin" | "office" | "field" | "viewer";
export type SupervisorMode = "autopilot" | "ask_before_sending" | "paused";

export interface BrandingColors {
  sidebar_from: string;
  sidebar_via: string;
  sidebar_to: string;
  primary: string;
  primary_foreground: string;
  accent: string;
  ai_badge: string;
  success: string;
  warning: string;
  danger: string;
  chart_1: string;
  chart_2: string;
  chart_3: string;
  chart_4: string;
}

export interface Branding {
  app_name?: string;
  app_subtitle?: string;
  logo_url?: string | null;
  logo_mark_url?: string | null;
  favicon_url?: string | null;
  colors?: Partial<BrandingColors>;
  font?: string;
  radius?: string;
  show_powered_by?: boolean;
  powered_by_label?: string;
  powered_by_url?: string;
  login_background_url?: string | null;
}

/** The subset of a workspaces row the UI needs. */
export interface WorkspaceContext {
  id: string;
  slug: string;
  custom_domain?: string | null;
  name: string;
  branding: Branding;
  trade_preset: string;
  divisions: Division[];
  terminology: Partial<Terminology>;
  qualification_questions?: QualificationQuestion[];
  currency: string;
  locale: string;
  timezone: string;
  supervisor_mode: SupervisorMode;
  owner_display_name: string | null;
  plan_name: string;
  seat_limit: number;
}

/** Locale-only fields used by formatting helpers. */
export type FormatContext = Pick<WorkspaceContext, "currency" | "locale" | "timezone">;
