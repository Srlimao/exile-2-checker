import {
  computeCandidateScore,
  escapeRegexLiteral,
  findAnchoredCandidate,
  findFullLineCandidate,
  findSignedNumericCandidate,
  type ModSamples,
  type TokenCandidate,
} from "./waystone-regex-fallbacks.js";

export { escapeRegexLiteral };

export const POE2_REGEX_MAX_LENGTH = 250;

export interface RegexTokenCoverage {
  token: string;
  covers: string[];
}

export interface TokenGroupOptions {
  mode: "or" | "and";
  compact: boolean;
}

const INVISIBLE_CHARS_RE = /[\u3164\u200B-\u200F\uFEFF]/g;

export function cleanModString(raw: string): string {
  return raw.replace(INVISIBLE_CHARS_RE, "").toLowerCase();
}

export function renderSampleMod(raw: string, sampleNum = "42"): string {
  return cleanModString(raw).replace(/#/g, sampleNum);
}

function makeModSamples(raw: string): ModSamples {
  return {
    raw,
    clean: cleanModString(raw),
    samples: [renderSampleMod(raw, "42"), renderSampleMod(raw, "1")],
  };
}

function gatherUnanchoredCandidates(
  mod: ModSamples,
  targetMods: ModSamples[],
  avoidSamples: string[],
  compact: boolean,
): TokenCandidate[] {
  const candidates: TokenCandidate[] = [];
  const seen = new Set<string>();
  const lines = mod.clean.split("\n");

  for (const line of lines) {
    const segments = line
      .split(/[+-]?#/)
      .map((s) => s.trim())
      .filter(Boolean);

    for (const seg of segments) {
      const hardMin = compact
        ? Math.min(4, seg.length)
        : Math.min(5, seg.length);
      const maxLen = Math.min(seg.length, compact ? 20 : 24);

      for (let len = hardMin; len <= maxLen; len++) {
        for (let i = 0; i <= seg.length - len; i++) {
          const sub = seg.slice(i, i + len);
          if (sub.startsWith(" ") || sub.endsWith(" ")) continue;
          if (sub.includes('"')) continue;
          if (seen.has(sub)) continue;
          seen.add(sub);

          let collides = false;
          for (const avoid of avoidSamples) {
            if (avoid.includes(sub)) {
              collides = true;
              break;
            }
          }
          if (collides) continue;

          const covers = targetMods
            .filter(
              (t) => t.samples[0].includes(sub) && t.samples[1].includes(sub),
            )
            .map((t) => t.raw);
          if (!covers.includes(mod.raw)) continue;

          const token = escapeRegexLiteral(sub);
          const hasSpaceOrPercent = sub.includes(" ") || sub.includes("%");
          const startsWord = i === 0 || seg[i - 1] === " ";
          const bareShortPenalty =
            !hasSpaceOrPercent && sub.length < 6 ? 1.5 : 0;

          candidates.push({
            token,
            length: token.length,
            covers,
            hasSpaceOrPercent,
            startsWord,
            bareShortPenalty,
          });
        }
      }
    }
  }

  return candidates;
}

function getCandidatesForMod(
  mod: ModSamples,
  targetMods: ModSamples[],
  avoidSamples: string[],
  compact: boolean,
): TokenCandidate[] {
  const literal = gatherUnanchoredCandidates(
    mod,
    targetMods,
    avoidSamples,
    compact,
  );
  if (literal.length > 0) return literal;

  const anchored = findAnchoredCandidate(mod, targetMods, avoidSamples, compact);
  if (anchored) return [anchored];

  const signed = findSignedNumericCandidate(mod, targetMods, avoidSamples);
  if (signed) return [signed];

  return [findFullLineCandidate(mod, targetMods, avoidSamples)];
}

export function buildTokensForGroup(
  targetMods: string[],
  allMods: string[],
  headerAvoidTexts: string[],
  opts: TokenGroupOptions,
): RegexTokenCoverage[] {
  const uniqueTargets = [...new Set(targetMods)];
  if (uniqueTargets.length === 0) return [];

  const targetSet = new Set(uniqueTargets);
  const allSamples = allMods.map(makeModSamples);
  const cleanHeaders = headerAvoidTexts
    .map((h) => cleanModString(h))
    .filter(Boolean);

  const targetSamples = uniqueTargets.map(makeModSamples);

  if (opts.mode === "and") {
    return targetSamples.map((mod) => {
      const avoid = [
        ...allSamples
          .filter((s) => s.raw !== mod.raw)
          .flatMap((s) => s.samples),
        ...cleanHeaders,
      ];
      const candidates = getCandidatesForMod(mod, [mod], avoid, opts.compact);
      const selfSet = new Set([mod.raw]);
      candidates.sort(
        (a, b) =>
          computeCandidateScore(a, selfSet, opts.compact) -
            computeCandidateScore(b, selfSet, opts.compact) ||
          a.length - b.length,
      );
      return { token: candidates[0].token, covers: [mod.raw] };
    });
  }

  const avoid = [
    ...allSamples
      .filter((s) => !targetSet.has(s.raw))
      .flatMap((s) => s.samples),
    ...cleanHeaders,
  ];

  const candidatesByMod = new Map<string, TokenCandidate[]>();
  for (const mod of targetSamples) {
    candidatesByMod.set(
      mod.raw,
      getCandidatesForMod(mod, targetSamples, avoid, opts.compact),
    );
  }

  const remaining = new Set(uniqueTargets);
  const chosen: RegexTokenCoverage[] = [];

  while (remaining.size > 0) {
    let best: TokenCandidate | null = null;
    let bestScore = Number.POSITIVE_INFINITY;

    for (const modRaw of remaining) {
      const cands = candidatesByMod.get(modRaw) ?? [];
      for (const cand of cands) {
        const score = computeCandidateScore(cand, remaining, opts.compact);
        if (
          score < bestScore ||
          (score === bestScore && best && cand.length < best.length)
        ) {
          best = cand;
          bestScore = score;
        }
      }
    }

    if (!best) break;
    const coveredNow = best.covers.filter((c) => remaining.has(c));
    chosen.push({ token: best.token, covers: coveredNow });
    for (const c of best.covers) remaining.delete(c);
  }

  return chosen;
}
