import type { TradePreset, TradePresetKey } from "./types";
import { generalContracting } from "./general-contracting";
import { roofing } from "./roofing";
import { landscaping } from "./landscaping";
import { concreteMasonry } from "./concrete-masonry";
import { flooring } from "./flooring";
import { hvac } from "./hvac";
import { plumbing } from "./plumbing";
import { electrical } from "./electrical";
import { painting } from "./painting";
import { cleaningHomeServices } from "./cleaning-home-services";

export * from "./types";
export { DEFAULT_PIPELINE_STAGES, COMMON_QUESTIONS } from "./common";

/** "custom" starts from General Contracting and is edited after provisioning. */
export const TRADE_PRESETS: Record<Exclude<TradePresetKey, "custom">, TradePreset> = {
  general_contracting: generalContracting,
  roofing: roofing,
  landscaping: landscaping,
  concrete_masonry: concreteMasonry,
  flooring: flooring,
  hvac: hvac,
  plumbing: plumbing,
  electrical: electrical,
  painting: painting,
  cleaning_home_services: cleaningHomeServices,
};

export const TRADE_PRESET_LIST: TradePreset[] = Object.values(TRADE_PRESETS);

export function getTradePreset(key: string | null | undefined): TradePreset {
  if (key && key in TRADE_PRESETS) return TRADE_PRESETS[key as keyof typeof TRADE_PRESETS];
  return { ...TRADE_PRESETS.general_contracting, key: "custom", label: "Custom" };
}
