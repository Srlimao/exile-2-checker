import { ItemCategory, ItemRarity, type ParsedItem } from "@/parser";
import type { MapCheckConfig } from "../map-check/common";
import {
  prepareMapStats,
  type PreparedStat,
} from "../map-check/prepare-map-stats";

export type MapTriageVerdict = "MAP_DANGER" | "MAP_WARN" | "MAP_SAFE" | "UNID";

export interface MatchedMapMod {
  matcher: string;
  text: string;
  roll?: number;
  decision: "d" | "w" | "g";
}

export interface MapTriageResult {
  kind: "map";
  verdict: MapTriageVerdict;
  itemName: string;
  mapTier?: number;
  profile: number;
  reasons: string[];
  dangerCount: number;
  warningCount: number;
  goodCount: number;
  flaggedMods: MatchedMapMod[];
}

export function isWaystoneItem(item: ParsedItem): boolean {
  return (
    (item.category === ItemCategory.Map ||
      item.category === ItemCategory.Waystone) &&
    item.rarity !== ItemRarity.Unique
  );
}

export function formatMapModText(matcher: string, roll?: number): string {
  if (roll == null) return matcher;
  return matcher.replace(/(?<![#])([+-])?#/gm, (_, sign?: string) => {
    if (sign === "-") return roll < 0 ? String(roll) : `-${roll}`;
    if (sign === "+") return roll < 0 ? String(roll) : `+${roll}`;
    return String(roll);
  });
}

export function evaluateWaystoneMap(
  item: ParsedItem,
  mapConfig: MapCheckConfig,
  statsOverride?: PreparedStat[],
): MapTriageResult | null {
  if (!isWaystoneItem(item)) return null;

  const itemName = item.info.name || item.info.refName;
  const mapTier = item.mapTier ?? item.info.map?.tier;
  const profile = mapConfig.profile;

  if (item.isUnidentified) {
    return {
      kind: "map",
      verdict: "UNID",
      itemName,
      mapTier,
      profile,
      reasons: mapTier != null ? [`T${mapTier}`, "Unidentified"] : ["Unidentified"],
      dangerCount: 0,
      warningCount: 0,
      goodCount: 0,
      flaggedMods: [],
    };
  }

  const decisionMap = new Map<string, string>();
  for (const entry of mapConfig.selectedStats) {
    decisionMap.set(entry.matcher, entry.decision[profile - 1] ?? "-");
  }

  const stats = statsOverride ?? prepareMapStats(item);
  const dangerMods: MatchedMapMod[] = [];
  const warningMods: MatchedMapMod[] = [];
  const goodMods: MatchedMapMod[] = [];

  for (const stat of stats) {
    const decision = decisionMap.get(stat.matcher);
    if (decision !== "d" && decision !== "w" && decision !== "g") continue;

    const matched: MatchedMapMod = {
      matcher: stat.matcher,
      text: formatMapModText(stat.matcher, stat.roll),
      roll: stat.roll,
      decision,
    };

    if (decision === "d") dangerMods.push(matched);
    else if (decision === "w") warningMods.push(matched);
    else goodMods.push(matched);
  }

  let verdict: MapTriageVerdict;
  if (dangerMods.length > 0) {
    verdict = "MAP_DANGER";
  } else if (warningMods.length > 0) {
    verdict = "MAP_WARN";
  } else {
    verdict = "MAP_SAFE";
  }

  const reasons: string[] = [];
  if (mapTier != null) reasons.push(`T${mapTier}`);
  if (dangerMods.length > 0) reasons.push(`${dangerMods.length} danger`);
  if (warningMods.length > 0) reasons.push(`${warningMods.length} warn`);
  if (dangerMods.length === 0 && warningMods.length === 0) {
    reasons.push("Clean");
    if (goodMods.length > 0) reasons.push(`${goodMods.length} good`);
  }

  return {
    kind: "map",
    verdict,
    itemName,
    mapTier,
    profile,
    reasons,
    dangerCount: dangerMods.length,
    warningCount: warningMods.length,
    goodCount: goodMods.length,
    flaggedMods: [...dangerMods, ...warningMods, ...goodMods],
  };
}
