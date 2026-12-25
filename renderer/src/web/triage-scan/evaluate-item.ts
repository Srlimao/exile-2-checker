import {
  ItemCategory,
  ItemRarity,
  itemIsModifiable,
  type ParsedItem,
} from "@/parser";
import { MARTIAL_WEAPON, SHIELD } from "@/parser/meta";
import { EXPLICIT_MOD_TYPES, ModifierType } from "@/parser/modifiers";
import type { SlotGroup, TriageScanWidget, WantedModRule } from "./widget";

export type TriageVerdict = "CHECK" | "CRAFT" | "SELL" | "UNID";

export interface MatchedTriageMod {
  ruleId: string;
  label: string;
  statRef: string;
  tier: number;
  hasExplicitTier: boolean;
  chase: boolean;
  fractured: boolean;
  generation?: "prefix" | "suffix";
}

export interface TriageResult {
  verdict: TriageVerdict;
  reasons: string[];
  matchedMods: MatchedTriageMod[];
  slot: SlotGroup;
  openPrefixes: number;
  openSuffixes: number;
  itemName: string;
}

const CASTER_WEAPONS = new Set<ItemCategory>([
  ItemCategory.Wand,
  ItemCategory.Staff,
  ItemCategory.Sceptre,
]);

export function getSlotGroup(category?: ItemCategory): SlotGroup | null {
  if (!category) return null;
  if (category === ItemCategory.Boots) return "boots";
  if (category === ItemCategory.Gloves) return "gloves";
  if (category === ItemCategory.Helmet) return "helmet";
  if (category === ItemCategory.BodyArmour) return "body_armour";
  if (SHIELD.has(category)) return "shield_focus";
  if (category === ItemCategory.Amulet) return "amulet";
  if (category === ItemCategory.Ring) return "ring";
  if (category === ItemCategory.Belt) return "belt";
  if (category === ItemCategory.Quiver) return "quiver";
  if (CASTER_WEAPONS.has(category)) return "weapon_caster";
  if (MARTIAL_WEAPON.has(category)) return "weapon_martial";
  if (category === ItemCategory.Jewel || category === ItemCategory.AbyssJewel) {
    return "jewel";
  }
  return null;
}

function getApplicableRules(
  rules: WantedModRule[],
  slot: SlotGroup,
): WantedModRule[] {
  return rules.filter(
    (r) => r.enabled && r.pattern.trim().length > 0 && (r.slots.includes("any") || r.slots.includes(slot)),
  );
}

function pickBestMatchingRule(
  statRefs: string[],
  rules: WantedModRule[],
): { rule: WantedModRule; statRef: string } | null {
  let firstMatch: { rule: WantedModRule; statRef: string } | null = null;
  for (const rawRef of statRefs) {
    const refLower = rawRef.toLowerCase();
    for (const rule of rules) {
      if (refLower.includes(rule.pattern.trim().toLowerCase())) {
        if (rule.chase) {
          return { rule, statRef: rawRef };
        }
        if (!firstMatch) {
          firstMatch = { rule, statRef: rawRef };
        }
      }
    }
  }
  return firstMatch;
}

export function evaluateItemTriage(
  item: ParsedItem,
  config: Pick<TriageScanWidget, "gate" | "wantedMods">,
): TriageResult | null {
  const slot = getSlotGroup(item.category);
  if (!slot) return null;

  const { gate, wantedMods } = config;
  const itemName = item.info.name || item.info.refName;

  if (item.isUnidentified) {
    return {
      verdict: "UNID",
      reasons: ["Unidentified"],
      matchedMods: [],
      slot,
      openPrefixes: 0,
      openSuffixes: 0,
      itemName,
    };
  }

  if (item.rarity === ItemRarity.Unique) {
    if (gate.skipUniques) return null;
    return {
      verdict: "CHECK",
      reasons: ["Unique"],
      matchedMods: [],
      slot,
      openPrefixes: 0,
      openSuffixes: 0,
      itemName,
    };
  }

  if (item.rarity === ItemRarity.Normal || !item.rarity) {
    return null;
  }

  if (gate.minItemLevel > 0 && (item.itemLevel ?? 0) < gate.minItemLevel) {
    return {
      verdict: "SELL",
      reasons: [`ilvl < ${gate.minItemLevel}`],
      matchedMods: [],
      slot,
      openPrefixes: 0,
      openSuffixes: 0,
      itemName,
    };
  }

  const explicitMods = item.newMods.filter((m) =>
    EXPLICIT_MOD_TYPES.has(m.info.type),
  );

  let prefixCount = 0;
  let suffixCount = 0;
  for (const mod of explicitMods) {
    if (mod.info.generation === "prefix") prefixCount += 1;
    else if (mod.info.generation === "suffix") suffixCount += 1;
  }

  const maxPerSide =
    item.rarity === ItemRarity.Magic ? 1 : slot === "jewel" ? 2 : 3;
  const openPrefixes = Math.max(0, maxPerSide - prefixCount);
  const openSuffixes = Math.max(0, maxPerSide - suffixCount);
  const hasOpenAffix =
    item.rarity === ItemRarity.Magic || openPrefixes > 0 || openSuffixes > 0;

  const rules = getApplicableRules(wantedMods, slot);
  const matchedMods: MatchedTriageMod[] = [];

  for (const mod of explicitMods) {
    const statRefs = mod.stats.map((s) => s.stat.ref);
    const hit = pickBestMatchingRule(statRefs, rules);
    if (!hit) continue;

    const hasExplicitTier = mod.info.tier != null;
    const tier = hasExplicitTier
      ? mod.info.tier!
      : slot === "jewel"
        ? 1
        : 99;

    matchedMods.push({
      ruleId: hit.rule.id,
      label: hit.rule.label,
      statRef: hit.statRef,
      tier,
      hasExplicitTier,
      chase: Boolean(hit.rule.chase),
      fractured: mod.info.type === ModifierType.Fractured,
      generation:
        mod.info.generation === "prefix" || mod.info.generation === "suffix"
          ? mod.info.generation
          : undefined,
    });
  }

  matchedMods.sort((a, b) => a.tier - b.tier || Number(b.chase) - Number(a.chase));

  // Evaluate CHECK rules
  const checkReasons: string[] = [];
  const checkMatches = matchedMods.filter((m) => m.tier <= gate.checkMaxTier);
  if (
    gate.checkMinWantedCount > 0 &&
    checkMatches.length >= gate.checkMinWantedCount
  ) {
    checkReasons.push(`${checkMatches.length}× T≤${gate.checkMaxTier}`);
  }
  const chaseT1 = matchedMods.find((m) => m.chase && m.tier === 1);
  if (gate.enableChaseOverride && chaseT1) {
    checkReasons.push(`Chase T1 (${chaseT1.label})`);
  }
  const t2Matches = matchedMods.filter((m) => m.tier <= 2);
  if (
    gate.checkT2FallbackCount > 0 &&
    t2Matches.length >= gate.checkT2FallbackCount
  ) {
    checkReasons.push(`${t2Matches.length}× T1-T2`);
  }

  if (checkReasons.length > 0) {
    return {
      verdict: "CHECK",
      reasons: checkReasons,
      matchedMods,
      slot,
      openPrefixes,
      openSuffixes,
      itemName,
    };
  }

  // Evaluate CRAFT rules
  if (itemIsModifiable(item)) {
    const craftReasons: string[] = [];
    const craftMatches = matchedMods.filter((m) => m.tier <= gate.craftMaxTier);
    if (
      gate.craftMinWantedCount > 0 &&
      craftMatches.length >= gate.craftMinWantedCount &&
      (!gate.craftRequireOpenAffix || hasOpenAffix)
    ) {
      const openTag = hasOpenAffix
        ? item.rarity === ItemRarity.Magic
          ? " + magic"
          : " + open"
        : "";
      craftReasons.push(`${craftMatches.length}× T≤${gate.craftMaxTier}${openTag}`);
    }

    const fracturedMaxTier = Math.max(gate.craftMaxTier, 2);
    const fracturedHit = matchedMods.find(
      (m) => m.fractured && m.tier <= fracturedMaxTier,
    );
    if (gate.craftIncludeFractured && fracturedHit) {
      craftReasons.push(`Fractured T${fracturedHit.tier} (${fracturedHit.label})`);
    }

    if (craftReasons.length > 0) {
      return {
        verdict: "CRAFT",
        reasons: craftReasons,
        matchedMods,
        slot,
        openPrefixes,
        openSuffixes,
        itemName,
      };
    }
  }

  // Default: SELL
  const sellReasons: string[] = [];
  if (matchedMods.length === 0) {
    sellReasons.push("No wanted mods");
  } else if (!itemIsModifiable(item)) {
    sellReasons.push("Unmodifiable");
  } else if (gate.craftRequireOpenAffix && !hasOpenAffix) {
    sellReasons.push("No open affix");
  } else {
    sellReasons.push(`Best T${matchedMods[0].tier}`);
  }

  return {
    verdict: "SELL",
    reasons: sellReasons,
    matchedMods,
    slot,
    openPrefixes,
    openSuffixes,
    itemName,
  };
}
