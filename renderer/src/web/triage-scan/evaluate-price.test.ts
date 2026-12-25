import { describe, expect, it, vi } from "vitest";
import { ItemCategory, ItemRarity } from "@/parser";
import { createVirtualItem } from "@/parser/ParsedItem";
import type { CurrencyValue } from "@/web/background/Prices";
import {
  currencyAbbrev,
  currencyIconPath,
  evaluateNinjaPrice,
  type NinjaPriceLookup,
} from "./evaluate-price";

const EXALT_PER_DIV = 339;

function makeLookup(
  entries: Record<
    string,
    { primaryValue: number; sparkline?: { data?: Array<number | null> } }
  >,
): NinjaPriceLookup {
  return {
    findPriceByQuery: vi.fn((query) => entries[query.name] ?? null),
    autoCurrency: vi.fn((value, coreOnly = false): CurrencyValue => {
      const v = Array.isArray(value) ? value[0] : value;
      const ex = v * EXALT_PER_DIV;
      if (!coreOnly && ex >= EXALT_PER_DIV * 0.94) {
        return { min: v, max: v, currency: "div" };
      }
      return { min: ex, max: ex, currency: "exalted" };
    }),
  };
}

function makeItem(
  refName: string,
  category: ItemCategory,
  overrides: Partial<Parameters<typeof createVirtualItem>[0]> = {},
) {
  return createVirtualItem({
    info: {
      name: refName,
      refName,
      namespace: overrides.rarity === ItemRarity.Unique ? "UNIQUE" : "ITEM",
      icon: "https://web.poecdn.com/test.png",
      ...(overrides.rarity === ItemRarity.Unique
        ? { unique: { base: "Heavy Belt" } }
        : {}),
    } as never,
    category,
    rarity: ItemRarity.Normal,
    isUnidentified: false,
    ...overrides,
  });
}

describe("evaluateNinjaPrice", () => {
  it("evaluates currency/essence stacks with unit price, stack total, trend, and medium tier", () => {
    const essence = makeItem(
      "Greater Essence of Haste",
      ItemCategory.Currency,
      { stackSize: { value: 3, max: 10 } },
    );
    const lookup = makeLookup({
      "Greater Essence of Haste": {
        primaryValue: 9.1 / EXALT_PER_DIV,
        sparkline: { data: [-1, -4, -8, -12, -10, -14, -6] },
      },
    });

    const res = evaluateNinjaPrice(essence, lookup);
    expect(res).not.toBeNull();
    expect(res?.kind).toBe("price");
    expect(res?.unitCurrency).toBe("exalted");
    expect(res?.unitText).toBe("9\u200A.\u200A1");
    expect(res?.stackCount).toBe(3);
    expect(res?.stackCurrency).toBe("exalted");
    expect(res?.stackText).toBe("27");
    expect(res?.tier).toBe("medium");
    expect(res?.trend?.forecast).toBe("down");
  });

  it("classifies high-value Uniques in divines as high tier", () => {
    const headhunter = makeItem("Headhunter", ItemCategory.Belt, {
      rarity: ItemRarity.Unique,
    });
    const lookup = makeLookup({
      Headhunter: { primaryValue: 4.2 },
    });

    const res = evaluateNinjaPrice(headhunter, lookup);
    expect(res?.unitCurrency).toBe("div");
    expect(res?.unitText).toBe("4\u200A.\u200A2");
    expect(res?.tier).toBe("high");
    expect(res?.isUnique).toBe(true);
  });

  it("passes coreOnly=true for Divine Orb itself and classifies as high tier", () => {
    const div = makeItem("Divine Orb", ItemCategory.Currency, {
      stackSize: { value: 2, max: 20 },
    });
    const lookup = makeLookup({
      "Divine Orb": { primaryValue: 1 },
    });

    const res = evaluateNinjaPrice(div, lookup);
    expect(lookup.autoCurrency).toHaveBeenCalledWith(1, true);
    expect(res?.unitCurrency).toBe("exalted");
    expect(res?.unitText).toBe("339");
    expect(res?.stackText).toBe("678");
    expect(res?.tier).toBe("high");
  });

  it("formats fractional cheap currency (< 1 ex) as 1/N and low tier", () => {
    const cheap = makeItem("Orb of Transmutation", ItemCategory.Currency, {
      stackSize: { value: 1, max: 40 },
    });
    const lookup = makeLookup({
      "Orb of Transmutation": { primaryValue: 0.2 / EXALT_PER_DIV },
    });

    const res = evaluateNinjaPrice(cheap, lookup);
    expect(res?.unitCurrency).toBe("exalted");
    expect(res?.unitText).toBe("1\u200A/\u200A5");
    expect(res?.tier).toBe("low");
    expect(res?.stackCount).toBeUndefined();
  });

  it("returns null for gear basetypes, unidentified items, and missing snapshot entries", () => {
    const lookup = makeLookup({
      "Vaal Regalia": { primaryValue: 0.5 },
      "Unknown Item": { primaryValue: 1 },
    });

    const rareBoots = makeItem("Vaal Regalia", ItemCategory.Boots, {
      rarity: ItemRarity.Rare,
    });
    expect(evaluateNinjaPrice(rareBoots, lookup)).toBeNull();

    const normalHelm = makeItem("Vaal Regalia", ItemCategory.Helmet, {
      rarity: ItemRarity.Normal,
    });
    expect(evaluateNinjaPrice(normalHelm, lookup)).toBeNull();

    const unidUnique = makeItem("Headhunter", ItemCategory.Belt, {
      rarity: ItemRarity.Unique,
      isUnidentified: true,
    });
    expect(evaluateNinjaPrice(unidUnique, lookup)).toBeNull();

    const missing = makeItem("Never Seen Orb", ItemCategory.Currency);
    expect(evaluateNinjaPrice(missing, lookup)).toBeNull();
  });

  it("maps currency abbreviations and icon paths", () => {
    expect(currencyAbbrev("div")).toBe("div");
    expect(currencyAbbrev("exalted")).toBe("ex");
    expect(currencyAbbrev("chaos")).toBe("c");
    expect(currencyIconPath("div")).toBe("/images/divine.png");
    expect(currencyIconPath("exalted")).toBe("/images/exa.png");
    expect(currencyIconPath("chaos")).toBe("/images/chaos.png");
  });
});
