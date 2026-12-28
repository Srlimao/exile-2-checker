const REGEX_META_RE = /[.*+?^${}()|[\]\\]/g;

export interface ModSamples {
  raw: string;
  clean: string;
  samples: [string, string];
}

export interface TokenCandidate {
  token: string;
  length: number;
  covers: string[];
  hasSpaceOrPercent: boolean;
  startsWord: boolean;
  bareShortPenalty: number;
}

export function escapeRegexLiteral(s: string): string {
  return s.replace(/"/g, "").replace(REGEX_META_RE, "\\$&");
}

function matchesAvoidRegex(regex: RegExp, avoidSamples: string[]): boolean {
  for (const avoid of avoidSamples) {
    if (regex.test(avoid)) return true;
  }
  return false;
}

function matchesAllSamples(regex: RegExp, mod: ModSamples): boolean {
  return regex.test(mod.samples[0]) && regex.test(mod.samples[1]);
}

export function computeCandidateScore(
  cand: TokenCandidate,
  remaining: Set<string>,
  compact: boolean,
): number {
  let newlyCovered = 0;
  for (const c of cand.covers) {
    if (remaining.has(c)) newlyCovered++;
  }
  if (newlyCovered === 0) return Number.POSITIVE_INFINITY;

  const base = (cand.length + 1) / newlyCovered;
  const spaceBonus = cand.hasSpaceOrPercent ? 0.6 : 0;
  const wordBonus = cand.startsWord ? 0.35 : 0;
  const shortPenalty = compact ? 0 : cand.bareShortPenalty;
  return base - spaceBonus - wordBonus + shortPenalty;
}

export function findAnchoredCandidate(
  mod: ModSamples,
  targetMods: ModSamples[],
  avoidSamples: string[],
  compact: boolean,
): TokenCandidate | null {
  const candidates: TokenCandidate[] = [];
  const lines = mod.clean.split("\n");

  for (const line of lines) {
    const firstHash = line.indexOf("#");
    const lastHash = line.lastIndexOf("#");

    const prefixSeg =
      firstHash === -1
        ? line.trim()
        : line.slice(0, firstHash).replace(/[+-]$/, "").trim();
    if (prefixSeg.length > 0) {
      const minLen = Math.min(4, prefixSeg.length);
      for (let len = minLen; len <= prefixSeg.length; len++) {
        const sub = prefixSeg.slice(0, len).trimEnd();
        if (!sub || sub.includes('"')) continue;
        const token = `^${escapeRegexLiteral(sub)}`;
        const regex = new RegExp(token, "im");
        if (
          !matchesAvoidRegex(regex, avoidSamples) &&
          matchesAllSamples(regex, mod)
        ) {
          const covers = targetMods
            .filter((t) => matchesAllSamples(regex, t))
            .map((t) => t.raw);
          candidates.push({
            token,
            length: token.length,
            covers,
            hasSpaceOrPercent: sub.includes(" ") || sub.includes("%"),
            startsWord: true,
            bareShortPenalty: 0,
          });
          break;
        }
      }
    }

    const suffixSeg =
      lastHash === -1
        ? line.trim()
        : line.slice(lastHash + 1).replace(/^%/, "").trim();
    if (suffixSeg.length > 0) {
      const minLen = Math.min(4, suffixSeg.length);
      for (let len = minLen; len <= suffixSeg.length; len++) {
        const sub = suffixSeg.slice(suffixSeg.length - len).trimStart();
        if (!sub || sub.includes('"')) continue;
        const token = `${escapeRegexLiteral(sub)}$`;
        const regex = new RegExp(token, "im");
        if (
          !matchesAvoidRegex(regex, avoidSamples) &&
          matchesAllSamples(regex, mod)
        ) {
          const covers = targetMods
            .filter((t) => matchesAllSamples(regex, t))
            .map((t) => t.raw);
          candidates.push({
            token,
            length: token.length,
            covers,
            hasSpaceOrPercent: sub.includes(" ") || sub.includes("%"),
            startsWord: false,
            bareShortPenalty: 0,
          });
          break;
        }
      }
    }
  }

  if (candidates.length === 0) return null;
  const selfSet = new Set([mod.raw]);
  candidates.sort(
    (a, b) =>
      computeCandidateScore(a, selfSet, compact) -
        computeCandidateScore(b, selfSet, compact) || a.length - b.length,
  );
  return candidates[0];
}

export function findSignedNumericCandidate(
  mod: ModSamples,
  targetMods: ModSamples[],
  avoidSamples: string[],
): TokenCandidate | null {
  for (const line of mod.clean.split("\n")) {
    const m = line.match(/([+-])#(%?)\s*(.+)/);
    if (!m) continue;
    const sign = escapeRegexLiteral(m[1]);
    const pct = m[2] ? "%?" : "";
    const rest = m[3].trim();
    const minLen = Math.min(4, rest.length);

    for (let len = minLen; len <= rest.length; len++) {
      const restSub = rest.slice(0, len);
      if (restSub.endsWith(" ")) continue;
      if (restSub.includes("#") || restSub.includes('"')) continue;
      const token = `${sign}\\d+${pct}.*${escapeRegexLiteral(restSub)}`;
      const regex = new RegExp(token, "im");
      if (
        !matchesAvoidRegex(regex, avoidSamples) &&
        matchesAllSamples(regex, mod)
      ) {
        const covers = targetMods
          .filter((t) => matchesAllSamples(regex, t))
          .map((t) => t.raw);
        return {
          token,
          length: token.length,
          covers,
          hasSpaceOrPercent: true,
          startsWord: true,
          bareShortPenalty: 0,
        };
      }
    }
  }
  return null;
}

export function findFullLineCandidate(
  mod: ModSamples,
  targetMods: ModSamples[],
  avoidSamples: string[],
): TokenCandidate {
  const lines = mod.clean
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  for (const anchored of [true, false]) {
    for (const line of lines) {
      const core = line.split("#").map(escapeRegexLiteral).join("\\d+");
      const token = anchored ? `^${core}$` : core;
      const regex = new RegExp(token, "im");
      if (
        !matchesAvoidRegex(regex, avoidSamples) &&
        matchesAllSamples(regex, mod)
      ) {
        const covers = targetMods
          .filter((t) => matchesAllSamples(regex, t))
          .map((t) => t.raw);
        return {
          token,
          length: token.length,
          covers,
          hasSpaceOrPercent: true,
          startsWord: true,
          bareShortPenalty: 0,
        };
      }
    }
  }

  const fallbackCore = (lines[0] ?? mod.clean)
    .split("#")
    .map(escapeRegexLiteral)
    .join("\\d+");
  return {
    token: fallbackCore,
    length: fallbackCore.length,
    covers: [mod.raw],
    hasSpaceOrPercent: true,
    startsWord: true,
    bareShortPenalty: 0,
  };
}
