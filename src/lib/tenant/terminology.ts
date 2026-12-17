import type { Terminology } from "@/config/trade-presets/types";

export const DEFAULT_TERMINOLOGY: Terminology = {
  site_visit: "Site visit",
  job: "Job",
  field_team: "Field team",
  quote: "Quote",
  customer: "Client",
};

export type TermKey = keyof Terminology;

/** Look up one term with a safe fallback. */
export function term(terminology: Partial<Terminology> | null | undefined, key: TermKey): string {
  const value = terminology?.[key];
  return typeof value === "string" && value.trim() ? value : DEFAULT_TERMINOLOGY[key];
}

/**
 * Render a template like "{site_visit} reminders" with workspace terms.
 * Inside a sentence (not at the start) the term is lower-cased: "Book roof inspections".
 * Extra variables (e.g. {owner}) can be passed in `vars`.
 */
export function renderTemplate(template: string, terminology: Partial<Terminology> | null | undefined, vars: Record<string, string> = {}): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string, offset: number) => {
    if (key in vars) return vars[key];
    if (key in DEFAULT_TERMINOLOGY) {
      const value = term(terminology, key as TermKey);
      return offset === 0 ? value : value.charAt(0).toLowerCase() + value.slice(1);
    }
    return match;
  });
}
