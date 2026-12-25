import type { Widget } from "../overlay/widgets.js";

export type SlotGroup =
  | "any"
  | "boots"
  | "gloves"
  | "helmet"
  | "body_armour"
  | "shield_focus"
  | "amulet"
  | "ring"
  | "belt"
  | "quiver"
  | "weapon_martial"
  | "weapon_caster"
  | "jewel";

export const ALL_SLOT_GROUPS: Array<{ id: SlotGroup; label: string }> = [
  { id: "any", label: "Any" },
  { id: "boots", label: "Boots" },
  { id: "gloves", label: "Gloves" },
  { id: "helmet", label: "Helmet" },
  { id: "body_armour", label: "Body" },
  { id: "shield_focus", label: "Shield/Focus" },
  { id: "amulet", label: "Amulet" },
  { id: "ring", label: "Ring" },
  { id: "belt", label: "Belt" },
  { id: "quiver", label: "Quiver" },
  { id: "weapon_martial", label: "Martial Wep" },
  { id: "weapon_caster", label: "Caster Wep" },
  { id: "jewel", label: "Jewel" },
];

export interface WantedModRule {
  id: string;
  label: string;
  /** Case-insensitive substring matched against canonical English `stat.ref`. */
  pattern: string;
  slots: SlotGroup[];
  /** If true and rolled at Tier 1, instantly triggers CHECK when `enableChaseOverride` is on. */
  chase?: boolean;
  enabled: boolean;
}

export interface TriageGateConfig {
  checkMinWantedCount: number;
  checkMaxTier: number;
  /** If > 0, this many wanted mods at T1-T2 also flags CHECK (0 disables). */
  checkT2FallbackCount: number;
  enableChaseOverride: boolean;
  craftMinWantedCount: number;
  craftMaxTier: number;
  craftRequireOpenAffix: boolean;
  craftIncludeFractured: boolean;
  minItemLevel: number;
  skipUniques: boolean;
}

export type BadgePlacement = "auto" | "pinned" | "cursor";

export type PinnedAnchor =
  | "top-center"
  | "top-left"
  | "top-right"
  | "bottom-center"
  | "custom";

export const PINNED_ANCHORS: Array<{ id: PinnedAnchor; label: string }> = [
  { id: "top-center", label: "Top-Center" },
  { id: "top-left", label: "Top-Left" },
  { id: "top-right", label: "Top-Right" },
  { id: "bottom-center", label: "Bottom-Center" },
  { id: "custom", label: "Custom" },
];

export interface TriageScanWidget extends Widget {
  toggleKey: string | null;
  holdKey: string | null;
  probeIntervalMs: number;
  settleMs: number;
  minMovePx: number;
  badgeOffsetX: number;
  badgeOffsetY: number;
  showModDetails: boolean;
  showSellBadge: boolean;
  checkWaystones: boolean;
  showNinjaPrices: boolean;
  gamepadAutoPoll: boolean;
  gamepadPollMs: number;
  autoEnableInHideout: boolean;
  autoEnableInTown: boolean;
  badgePlacement: BadgePlacement;
  pinnedAnchor: PinnedAnchor;
  pinnedX: number;
  pinnedY: number;
  gate: TriageGateConfig;
  wantedMods: WantedModRule[];
}

export type TriagePresetId = "strict" | "balanced" | "leagueStart";

export const TRIAGE_PRESETS: Record<
  TriagePresetId,
  { label: string; gate: Partial<TriageGateConfig> }
> = {
  strict: {
    label: "Strict (2× T1)",
    gate: {
      checkMinWantedCount: 2,
      checkMaxTier: 1,
      checkT2FallbackCount: 3,
      enableChaseOverride: true,
      craftMinWantedCount: 1,
      craftMaxTier: 1,
      craftRequireOpenAffix: true,
      craftIncludeFractured: true,
    },
  },
  balanced: {
    label: "Balanced (2× T1–T2)",
    gate: {
      checkMinWantedCount: 2,
      checkMaxTier: 2,
      checkT2FallbackCount: 0,
      enableChaseOverride: true,
      craftMinWantedCount: 1,
      craftMaxTier: 2,
      craftRequireOpenAffix: true,
      craftIncludeFractured: true,
    },
  },
  leagueStart: {
    label: "League Start (2× T1–T3)",
    gate: {
      checkMinWantedCount: 2,
      checkMaxTier: 3,
      checkT2FallbackCount: 0,
      enableChaseOverride: true,
      craftMinWantedCount: 1,
      craftMaxTier: 2,
      craftRequireOpenAffix: false,
      craftIncludeFractured: true,
    },
  },
};

export function createDefaultGateConfig(): TriageGateConfig {
  return {
    checkMinWantedCount: 2,
    checkMaxTier: 1,
    checkT2FallbackCount: 3,
    enableChaseOverride: true,
    craftMinWantedCount: 1,
    craftMaxTier: 1,
    craftRequireOpenAffix: true,
    craftIncludeFractured: true,
    minItemLevel: 0,
    skipUniques: false,
  };
}
