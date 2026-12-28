import { STAT_BY_MATCH_STR } from "@/assets/data";

export interface WaystoneRegexOptions {
  excludeDanger: boolean;
  excludeWarning: boolean;
  goodMode: "off" | "any" | "all";
  invertMatch: boolean;
  compact: boolean;
  minTier: number | null;
  maxTier: number | null;
  minRevives: number | null;
  corrupted: "any" | "uncorrupted" | "corrupted";
}

export function defaultWaystoneRegexOptions(): WaystoneRegexOptions {
  return {
    excludeDanger: true,
    excludeWarning: true,
    goodMode: "off",
    invertMatch: false,
    compact: false,
    minTier: null,
    maxTier: null,
    minRevives: null,
    corrupted: "any",
  };
}

export interface MapCheckConfig {
  profile: number;
  showNewStats: boolean;
  selectedStats: MapCheckStat[];
  regex?: WaystoneRegexOptions;
}

export interface MapCheckStat {
  matcher: string;
  decision: string;
}

export enum StatTag {
  Outdated = 1,
  HeistExclusive,
  UberMapExclusive,
}

export interface StatMatcher {
  matchStr: string;
  tag?: StatTag;
}

export function decisionHasColor(decisionSet: string, profileName: number) {
  // Three profiles stored as "---"
  // -: undefined
  // d: deadly mod
  // w: warning
  // g: good mod
  // s: marked as seen
  const idx = profileName - 1;
  return decisionSet[idx] !== "-" && decisionSet[idx] !== "s";
}

export function nextDecision(current: string): string {
  switch (current) {
    case "d":
      return "w";
    case "w":
      return "g";
    case "g":
      return "s";
  }
  return "d";
}

export function decisionCreate(
  value: string,
  profileName: number,
  updateSet = "---",
) {
  const idx = profileName - 1;
  const split = updateSet.split("");
  split[idx] = value;
  return split.join("");
}

export function isOutdated(profileName: number, stat: MapCheckStat): boolean {
  return (
    decisionHasColor(stat.decision, profileName) &&
    STAT_BY_MATCH_STR(stat.matcher) == null
  );
}
