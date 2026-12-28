import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { defaultWaystoneRegexOptions } from "./common";
import {
  generateWaystoneRegex,
  type WaystoneLocaleData,
} from "./waystone-regex";
import { cleanModString, renderSampleMod } from "./waystone-regex-tokens";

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

function unwrapNegatedBlock(regexStr: string): string {
  expect(regexStr.startsWith('"!')).toBe(true);
  expect(regexStr.endsWith('"')).toBe(true);
  return regexStr.slice(2, -1);
}

describe("waystone-regex exhaustive EN/PT collision checks", () => {
  it("generates a collision-free regex for every single EN AreaMod", () => {
    expect(EN_MODS.length).toBeGreaterThan(100);
    const cleanHeaders = EN_LOCALE.headerAvoidTexts.map(cleanModString);

    for (const mod of EN_MODS) {
      const res = generateWaystoneRegex({
        selectedStats: [{ matcher: mod, decision: "d--" }],
        profile: 1,
        options: defaultWaystoneRegexOptions(),
        allAreaMods: EN_MODS,
        locale: EN_LOCALE,
      });

      const pattern = unwrapNegatedBlock(res.regex);
      const re = new RegExp(pattern, "im");

      expect(re.test(renderSampleMod(mod, "42")), `self(42): ${mod} -> ${pattern}`).toBe(true);
      expect(re.test(renderSampleMod(mod, "1")), `self(1): ${mod} -> ${pattern}`).toBe(true);

      for (const other of EN_MODS) {
        if (other === mod) continue;
        expect(re.test(renderSampleMod(other, "42")), `EN collision: "${mod}" (${pattern}) matched "${other}"`).toBe(false);
        expect(re.test(renderSampleMod(other, "1")), `EN collision(1): "${mod}" (${pattern}) matched "${other}"`).toBe(false);
      }

      for (const header of cleanHeaders) {
        expect(re.test(header), `EN header collision: "${mod}" (${pattern}) matched "${header}"`).toBe(false);
      }
    }
  });

  it("generates a collision-free regex for every single PT AreaMod (including signed pairs & U+3164)", () => {
    expect(PT_MODS.length).toBeGreaterThan(100);
    const cleanHeaders = PT_LOCALE.headerAvoidTexts.map(cleanModString);

    for (const mod of PT_MODS) {
      const res = generateWaystoneRegex({
        selectedStats: [{ matcher: mod, decision: "d--" }],
        profile: 1,
        options: defaultWaystoneRegexOptions(),
        allAreaMods: PT_MODS,
        locale: PT_LOCALE,
      });

      const pattern = unwrapNegatedBlock(res.regex);
      const re = new RegExp(pattern, "im");

      expect(re.test(renderSampleMod(mod, "42")), `self(42): ${mod} -> ${pattern}`).toBe(true);
      expect(re.test(renderSampleMod(mod, "1")), `self(1): ${mod} -> ${pattern}`).toBe(true);

      for (const other of PT_MODS) {
        if (other === mod) continue;
        expect(re.test(renderSampleMod(other, "42")), `PT collision: "${mod}" (${pattern}) matched "${other}"`).toBe(false);
        expect(re.test(renderSampleMod(other, "1")), `PT collision(1): "${mod}" (${pattern}) matched "${other}"`).toBe(false);
      }

      for (const header of cleanHeaders) {
        expect(re.test(header), `PT header collision: "${mod}" (${pattern}) matched "${header}"`).toBe(false);
      }
    }
  });
});
