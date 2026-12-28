import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { defaultWaystoneRegexOptions } from "./common";
import {
  buildCorruptedRegex,
  buildRevivesRegex,
  buildTierRegex,
  generateWaystoneRegex,
  POE2_REGEX_MAX_LENGTH,
  type WaystoneLocaleData,
} from "./waystone-regex";
import { renderSampleMod } from "./waystone-regex-tokens";

function loadAreaMods(lang: "en" | "pt"): string[] {
  const file = path.resolve(process.cwd(), `public/data/${lang}/stats.ndjson`);
  const lines = fs.readFileSync(file, "utf8").split("\n").filter(Boolean);
  const out: string[] = [];
  for (const line of lines) {
    const stat = JSON.parse(line) as {
      fromAreaMods?: boolean;
      fromUberAreaMods?: boolean;
      fromHeistAreaMods?: boolean;
      matchers: Array<{ string: string }>;
    };
    if (!stat.fromAreaMods && !stat.fromUberAreaMods && !stat.fromHeistAreaMods)
      continue;
    for (const m of stat.matchers) {
      out.push(m.string);
    }
  }
  return out;
}

const EN_LOCALE: WaystoneLocaleData = {
  waystoneTier1Name: "Waystone (Tier 1)",
  revivesLabel: "Revives Available: ",
  corruptedLabel: "Corrupted",
  headerAvoidTexts: [
    "Waystone (Tier 15)",
    "Monster Level: 79",
    "Revives Available: 3",
    "Pack Size: +25%",
    "Magic Monsters: +25%",
    "Rare Monsters: +25%",
    "Waystone Drop Chance: +100%",
    "Item Rarity: +50%",
    "Monster Rarity: +50%",
    "Monster Effectiveness: +20%",
    "Rarity: Normal",
    "Rarity: Magic",
    "Rarity: Rare",
    "Corrupted",
  ],
};

const PT_LOCALE: WaystoneLocaleData = {
  waystoneTier1Name: "Pedra-guia (Nível 1)",
  revivesLabel: "Renascimentos Disponíveis: ",
  corruptedLabel: "Corrompido",
  headerAvoidTexts: [
    "Pedra-guia (Nível 15)",
    "Nível dos Monstros: 79",
    "Renascimentos Disponíveis: 3",
    "Tamanho de Grupos de Monstros: +25%",
    "Monstros Mágicos: +25%",
    "Monstros Raros: +25%",
    "Chance de obtenção de Pedra-guia: +100%",
    "Raridade de Itens: +50%",
    "Raridade de Monstros: +50%",
    "Efetividade dos Monstros: +20%",
    "Raridade: Normal",
    "Raridade: Mágico",
    "Raridade: Raro",
    "Corrompido",
  ],
};

const EN_MODS = loadAreaMods("en");
const PT_MODS = loadAreaMods("pt");
const splitBlocks = (s: string) => s.match(/"[^"]+"|\S+/g) ?? [];

describe("waystone-regex grouping, modes, and compaction", () => {
  const sampleBadMods = [
    "#% maximum Player Resistances",
    "Area has patches of Chilled Ground",
    "Area has patches of Ignited Ground",
    "Area has patches of Shocked Ground",
    "Monster Damage Penetrates #% Elemental Resistances",
    "Players are periodically Cursed with Temporal Chains",
    "Players have #% less Recovery Rate of Life and Energy Shield",
    "Monsters deal #% of Damage as Extra Chaos",
    "Monsters have #% increased Critical Hit Chance",
    "Monsters have #% Critical Damage Bonus",
  ];

  it("produces compact, readable set-cover regex for 10 typical EN bad mods", () => {
    const res = generateWaystoneRegex({
      selectedStats: sampleBadMods.map((m) => ({ matcher: m, decision: "d--" })),
      profile: 1,
      options: defaultWaystoneRegexOptions(),
      allAreaMods: EN_MODS,
      locale: EN_LOCALE,
    });

    expect(res.isOverLimit).toBe(false);
    expect(res.length).toBeLessThan(100);
    expect(res.badTokens.length).toBeLessThan(sampleBadMods.length);

    const pattern = res.regex.slice(2, -1);
    const re = new RegExp(pattern, "im");
    for (const m of sampleBadMods) {
      expect(re.test(renderSampleMod(m, "42"))).toBe(true);
    }
    expect(res.regex).not.toMatch(/[!|]chaos[|"]/);
  });

  it("auto-compacts when exceeding 250 chars and reports isOverLimit with goodMode='all'", () => {
    const resAuto = generateWaystoneRegex({
      selectedStats: EN_MODS.slice(0, 35).map((m) => ({
        matcher: m,
        decision: "g--",
      })),
      profile: 1,
      options: {
        ...defaultWaystoneRegexOptions(),
        goodMode: "all",
        compact: false,
      },
      allAreaMods: EN_MODS,
      locale: EN_LOCALE,
    });
    expect(resAuto.autoCompacted).toBe(true);

    const resOver = generateWaystoneRegex({
      selectedStats: EN_MODS.slice(0, 55).map((m) => ({
        matcher: m,
        decision: "g--",
      })),
      profile: 1,
      options: {
        ...defaultWaystoneRegexOptions(),
        goodMode: "all",
        compact: false,
      },
      allAreaMods: EN_MODS,
      locale: EN_LOCALE,
    });
    expect(resOver.maxLength).toBe(POE2_REGEX_MAX_LENGTH);
    expect(resOver.length).toBeGreaterThan(POE2_REGEX_MAX_LENGTH);
    expect(resOver.isOverLimit).toBe(true);
  });

  it("respects decision toggles, goodMode (off/any/all), invertMatch, profiles, and outdated stats", () => {
    const stats = [
      { matcher: "#% maximum Player Resistances", decision: "dw-" },
      { matcher: "Area has patches of Chilled Ground", decision: "w-d" },
      { matcher: "Area contains # additional Magic Chests", decision: "g--" },
      { matcher: "Area contains # additional Rare Chests", decision: "g--" },
      { matcher: "Old removed mod text", decision: "d--" },
    ];

    const anyGood = generateWaystoneRegex({
      selectedStats: stats,
      profile: 1,
      options: { ...defaultWaystoneRegexOptions(), goodMode: "any" },
      allAreaMods: EN_MODS,
      locale: EN_LOCALE,
    });
    expect(anyGood.counts).toEqual({
      danger: 1,
      warning: 1,
      good: 2,
      skippedOutdated: 1,
    });
    expect(splitBlocks(anyGood.regex).length).toBe(2);
    expect(anyGood.regex).toContain(' "!');

    const allGood = generateWaystoneRegex({
      selectedStats: stats,
      profile: 1,
      options: { ...defaultWaystoneRegexOptions(), goodMode: "all" },
      allAreaMods: EN_MODS,
      locale: EN_LOCALE,
    });
    expect(allGood.goodTokens.length).toBe(2);
    expect(splitBlocks(allGood.regex).length).toBe(3);

    const bricked = generateWaystoneRegex({
      selectedStats: stats,
      profile: 1,
      options: {
        ...defaultWaystoneRegexOptions(),
        goodMode: "any",
        invertMatch: true,
        excludeWarning: false,
      },
      allAreaMods: EN_MODS,
      locale: EN_LOCALE,
    });
    expect(bricked.goodTokens.length).toBe(0);
    expect(bricked.regex.startsWith('"')).toBe(true);
    expect(bricked.regex.includes("!")).toBe(false);

    const p2 = generateWaystoneRegex({
      selectedStats: stats,
      profile: 2,
      options: { ...defaultWaystoneRegexOptions(), excludeWarning: false },
      allAreaMods: EN_MODS,
      locale: EN_LOCALE,
    });
    expect(p2.regex).toBe("");
    expect(p2.counts.warning).toBe(1);
  });
});

describe("waystone-regex extra Waystone filters (EN & PT)", () => {
  it("matches exact Tier ranges against all 16 Waystone names in EN and PT", () => {
    const cases: Array<[number | null, number | null, number[]]> = [
      [15, 15, [15]],
      [14, 16, [14, 15, 16]],
      [5, 9, [5, 6, 7, 8, 9]],
      [8, 15, [8, 9, 10, 11, 12, 13, 14, 15]],
    ];

    for (const [lo, hi, expected] of cases) {
      for (const [name, template] of [
        [EN_LOCALE.waystoneTier1Name, (t: number) => `Waystone (Tier ${t})`],
        [PT_LOCALE.waystoneTier1Name, (t: number) => `Pedra-guia (Nível ${t})`],
      ] as const) {
        const block = buildTierRegex(lo, hi, name);
        expect(block).not.toBeNull();
        const re = new RegExp(block!.slice(1, -1), "i");
        const matched: number[] = [];
        for (let t = 1; t <= 16; t++) {
          if (re.test(template(t))) matched.push(t);
        }
        expect(matched, `${name} [${lo}..${hi}] -> ${block}`).toEqual(expected);
      }
    }

    expect(buildTierRegex(1, 16, EN_LOCALE.waystoneTier1Name)).toBeNull();
    expect(buildTierRegex(null, null, EN_LOCALE.waystoneTier1Name)).toBeNull();
  });

  it("matches exact Revives minimums in EN and PT", () => {
    expect(buildRevivesRegex(0, EN_LOCALE.revivesLabel, EN_LOCALE.headerAvoidTexts)).toBeNull();
    for (const [loc, prefix] of [
      [EN_LOCALE, "Revives Available: "],
      [PT_LOCALE, "Renascimentos Disponíveis: "],
    ] as const) {
      for (const min of [3, 6]) {
        const block = buildRevivesRegex(min, loc.revivesLabel, loc.headerAvoidTexts);
        expect(block).not.toBeNull();
        const re = new RegExp(block!.slice(1, -1), "i");
        for (let r = 0; r <= 6; r++) {
          expect(re.test(`${prefix}${r}`), `${block} vs ${r}`).toBe(r >= min);
        }
      }
    }
  });

  it("builds Corrupted / Uncorrupted filters in EN and PT without collisions", () => {
    expect(buildCorruptedRegex("any", EN_LOCALE.corruptedLabel, EN_MODS, EN_LOCALE.headerAvoidTexts)).toBeNull();
    for (const [loc, mods, word] of [
      [EN_LOCALE, EN_MODS, "Corrupted"],
      [PT_LOCALE, PT_MODS, "Corrompido"],
    ] as const) {
      const yes = buildCorruptedRegex("corrupted", loc.corruptedLabel, mods, loc.headerAvoidTexts)!;
      const no = buildCorruptedRegex("uncorrupted", loc.corruptedLabel, mods, loc.headerAvoidTexts)!;
      expect(no).toBe(`!${yes}`);
      expect(new RegExp(yes, "i").test(word)).toBe(true);
      for (const m of mods) {
        expect(new RegExp(yes, "i").test(renderSampleMod(m, "42"))).toBe(false);
      }
    }
  });
});
