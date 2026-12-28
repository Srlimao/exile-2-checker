import { CLIENT_STRINGS, ITEM_BY_REF, STATS_ITERATOR } from "@/assets/data";
import type { WaystoneRegexOptions } from "./common.js";
import {
  cleanModString,
  escapeRegexLiteral,
  renderSampleMod,
} from "./waystone-regex-tokens.js";

export interface WaystoneLocaleData {
  waystoneTier1Name: string;
  revivesLabel: string;
  corruptedLabel: string;
  headerAvoidTexts: string[];
}

function intRange(start: number, endInclusive: number): number[] {
  const out: number[] = [];
  for (let i = start; i <= endInclusive; i++) out.push(i);
  return out;
}

function digitClass(digits: number[]): string {
  if (digits.length === 0) return "";
  if (digits.length === 1) return String(digits[0]);
  if (digits.length === 2) return `[${digits[0]}${digits[1]}]`;
  return `[${digits[0]}-${digits[digits.length - 1]}]`;
}

export function buildTierRegex(
  minTier: number | null,
  maxTier: number | null,
  waystoneTier1Name: string,
): string | null {
  if (minTier == null && maxTier == null) return null;
  const lo = Math.max(1, Math.min(16, Math.trunc(minTier ?? 1)));
  const hi = Math.max(1, Math.min(16, Math.trunc(maxTier ?? 16)));
  if (lo > hi) return null;
  if (lo <= 1 && hi >= 16) return null;

  const match = cleanModString(waystoneTier1Name).match(/(.{2,3})1(\)?)$/);
  const prefix = match ? escapeRegexLiteral(match[1]) : "tier: ";
  const suffix = match && match[2] ? escapeRegexLiteral(match[2]) : "";

  const under10 = intRange(lo, Math.min(9, hi));
  const over10 = intRange(Math.max(10, lo), hi);

  const parts: string[] = [];
  if (under10.length > 0) parts.push(digitClass(under10));
  if (over10.length > 0) {
    const ones = over10.map((n) => n - 10);
    parts.push(`1${digitClass(ones)}`);
  }

  const body = parts.length === 2 ? `(${parts[0]}|${parts[1]})` : parts[0];
  return `"${prefix}${body}${suffix}"`;
}

export function buildRevivesRegex(
  minRevives: number | null,
  revivesLabel: string,
  otherHeaders: string[],
): string | null {
  if (minRevives == null) return null;
  const min = Math.trunc(minRevives);
  if (min <= 0 || min > 6) return null;

  const cleanLabel = cleanModString(revivesLabel);
  const cleanOthers = otherHeaders
    .map(cleanModString)
    .filter((h) => h && !h.includes(cleanLabel.trim()));

  let suffix = cleanLabel;
  for (
    let len = Math.min(4, cleanLabel.length);
    len <= cleanLabel.length;
    len++
  ) {
    const candidate = cleanLabel.slice(cleanLabel.length - len);
    if (!cleanOthers.some((h) => h.includes(candidate))) {
      suffix = candidate;
      break;
    }
  }

  const digits = min === 6 ? "6" : min === 5 ? "[56]" : `[${min}-6]`;
  return `"${escapeRegexLiteral(suffix)}${digits}"`;
}

export function buildCorruptedRegex(
  mode: WaystoneRegexOptions["corrupted"],
  corruptedLabel: string,
  allAreaMods: string[],
  otherHeaders: string[],
): string | null {
  if (mode === "any") return null;

  const cleanLabel = cleanModString(corruptedLabel).trim();
  const avoid = [
    ...allAreaMods.flatMap((m) => [
      renderSampleMod(m, "42"),
      renderSampleMod(m, "1"),
    ]),
    ...otherHeaders.map(cleanModString).filter((h) => h && h !== cleanLabel),
  ];

  let token = escapeRegexLiteral(cleanLabel);
  for (
    let len = Math.min(4, cleanLabel.length);
    len <= cleanLabel.length;
    len++
  ) {
    const sub = cleanLabel.slice(0, len);
    if (!avoid.some((a) => a.includes(sub))) {
      token = escapeRegexLiteral(sub);
      break;
    }
  }

  const needsQuotes = /\s/.test(token);
  const prefixed = mode === "corrupted" ? token : `!${token}`;
  return needsQuotes ? `"${prefixed}"` : prefixed;
}

export function getAllAreaModStrings(): string[] {
  const out: string[] = [];
  for (const stat of STATS_ITERATOR("AreaMods")) {
    if (!stat.fromAreaMods && !stat.fromUberAreaMods && !stat.fromHeistAreaMods)
      continue;
    for (const c of stat.matchers) {
      out.push(c.string);
    }
  }
  return out;
}

export function getWaystoneLocaleData(): WaystoneLocaleData {
  const cs = CLIENT_STRINGS;
  const waystoneTier1Name =
    ITEM_BY_REF("ITEM", "Waystone (Tier 1)")?.[0]?.name ?? "Waystone (Tier 1)";
  const headerAvoidTexts = [
    waystoneTier1Name,
    `${cs.WAYSTONE_MONSTER_LEVEL}79`,
    `${cs.WAYSTONE_REVIVES}3`,
    `${cs.WAYSTONE_PACK_SIZE}+25%`,
    `${cs.WAYSTONE_MAGIC_MONSTERS}+25%`,
    `${cs.WAYSTONE_RARE_MONSTERS}+25%`,
    `${cs.WAYSTONE_DROP_CHANCE}+100%`,
    `${cs.WAYSTONE_RARITY}+50%`,
    `${cs.WAYSTONE_MONSTER_RARITY}+50%`,
    `${cs.WAYSTONE_EFFECTIVENESS}+20%`,
    `${cs.RARITY}${cs.RARITY_NORMAL}`,
    `${cs.RARITY}${cs.RARITY_MAGIC}`,
    `${cs.RARITY}${cs.RARITY_RARE}`,
    cs.CORRUPTED,
  ].filter(Boolean);

  return {
    waystoneTier1Name,
    revivesLabel: cs.WAYSTONE_REVIVES,
    corruptedLabel: cs.CORRUPTED,
    headerAvoidTexts,
  };
}
