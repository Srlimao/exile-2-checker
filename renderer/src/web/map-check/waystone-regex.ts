import {
  defaultWaystoneRegexOptions,
  type MapCheckConfig,
  type MapCheckStat,
  type WaystoneRegexOptions,
} from "./common.js";
import {
  buildCorruptedRegex,
  buildRevivesRegex,
  buildTierRegex,
  getAllAreaModStrings,
  getWaystoneLocaleData,
  type WaystoneLocaleData,
} from "./waystone-regex-filters.js";
import {
  buildTokensForGroup,
  POE2_REGEX_MAX_LENGTH,
  type RegexTokenCoverage,
} from "./waystone-regex-tokens.js";

export {
  buildCorruptedRegex,
  buildRevivesRegex,
  buildTierRegex,
  POE2_REGEX_MAX_LENGTH,
};
export type { RegexTokenCoverage, WaystoneLocaleData };

export interface WaystoneRegexInput {
  selectedStats: MapCheckStat[];
  profile: number;
  options: WaystoneRegexOptions;
  allAreaMods: string[];
  locale: WaystoneLocaleData;
}

export interface WaystoneRegexResult {
  regex: string;
  length: number;
  maxLength: number;
  isOverLimit: boolean;
  autoCompacted: boolean;
  badTokens: RegexTokenCoverage[];
  goodTokens: RegexTokenCoverage[];
  counts: {
    danger: number;
    warning: number;
    good: number;
    skippedOutdated: number;
  };
}

export function generateWaystoneRegex(
  input: WaystoneRegexInput,
): WaystoneRegexResult {
  const { selectedStats, profile, options, allAreaMods, locale } = input;
  const allAreaModSet = new Set(allAreaMods);

  const dangerMods: string[] = [];
  const warningMods: string[] = [];
  const goodMods: string[] = [];
  let skippedOutdated = 0;

  for (const entry of selectedStats) {
    const decision = entry.decision[profile - 1] ?? "-";
    if (decision !== "d" && decision !== "w" && decision !== "g") continue;

    if (!allAreaModSet.has(entry.matcher)) {
      skippedOutdated++;
      continue;
    }

    if (decision === "d") dangerMods.push(entry.matcher);
    else if (decision === "w") warningMods.push(entry.matcher);
    else goodMods.push(entry.matcher);
  }

  const activeBadMods = [
    ...(options.excludeDanger ? dangerMods : []),
    ...(options.excludeWarning ? warningMods : []),
  ];
  const activeGoodMods =
    !options.invertMatch && options.goodMode !== "off" ? goodMods : [];

  const tierPart = buildTierRegex(
    options.minTier,
    options.maxTier,
    locale.waystoneTier1Name,
  );
  const revivesPart = buildRevivesRegex(
    options.minRevives,
    locale.revivesLabel,
    locale.headerAvoidTexts,
  );
  const corruptedPart = buildCorruptedRegex(
    options.corrupted,
    locale.corruptedLabel,
    allAreaMods,
    locale.headerAvoidTexts,
  );

  function assemble(compact: boolean) {
    const badTokens = buildTokensForGroup(
      activeBadMods,
      allAreaMods,
      locale.headerAvoidTexts,
      { mode: "or", compact },
    );
    const goodTokens = buildTokensForGroup(
      activeGoodMods,
      allAreaMods,
      locale.headerAvoidTexts,
      { mode: options.goodMode === "all" ? "and" : "or", compact },
    );

    const parts: string[] = [];
    if (tierPart) parts.push(tierPart);
    if (revivesPart) parts.push(revivesPart);
    if (corruptedPart) parts.push(corruptedPart);

    if (goodTokens.length > 0) {
      if (options.goodMode === "all") {
        parts.push(...goodTokens.map((t) => `"${t.token}"`));
      } else {
        parts.push(`"${goodTokens.map((t) => t.token).join("|")}"`);
      }
    }

    if (badTokens.length > 0) {
      const joined = badTokens.map((t) => t.token).join("|");
      parts.push(options.invertMatch ? `"${joined}"` : `"!${joined}"`);
    }

    return {
      regex: parts.join(" ").trim(),
      badTokens,
      goodTokens,
    };
  }

  let built = assemble(options.compact);
  let autoCompacted = false;

  if (!options.compact && built.regex.length > POE2_REGEX_MAX_LENGTH) {
    const compacted = assemble(true);
    if (compacted.regex.length < built.regex.length) {
      built = compacted;
      autoCompacted = true;
    }
  }

  return {
    regex: built.regex,
    length: built.regex.length,
    maxLength: POE2_REGEX_MAX_LENGTH,
    isOverLimit: built.regex.length > POE2_REGEX_MAX_LENGTH,
    autoCompacted,
    badTokens: built.badTokens,
    goodTokens: built.goodTokens,
    counts: {
      danger: dangerMods.length,
      warning: warningMods.length,
      good: goodMods.length,
      skippedOutdated,
    },
  };
}

export function generateWaystoneRegexFromApp(
  maps: MapCheckConfig,
  optionsOverride?: Partial<WaystoneRegexOptions>,
): WaystoneRegexResult {
  const options: WaystoneRegexOptions = {
    ...defaultWaystoneRegexOptions(),
    ...maps.regex,
    ...optionsOverride,
  };

  return generateWaystoneRegex({
    selectedStats: maps.selectedStats,
    profile: maps.profile,
    options,
    allAreaMods: getAllAreaModStrings(),
    locale: getWaystoneLocaleData(),
  });
}
