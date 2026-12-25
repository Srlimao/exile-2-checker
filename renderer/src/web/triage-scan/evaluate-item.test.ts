import { describe, expect, it } from "vitest";
import { ItemCategory, ItemRarity } from "@/parser";
import { createVirtualItem } from "@/parser/ParsedItem";
import { ModifierType } from "@/parser/modifiers";
import type { ParsedModifier } from "@/parser/advanced-mod-desc";
import { createDefaultGateConfig, TRIAGE_PRESETS } from "./widget";
import { createDefaultWantedMods } from "./default-wanted-mods";
import { evaluateItemTriage } from "./evaluate-item";

function makeMod(
  statRefs: string | string[],
  opts: {
    tier?: number;
    type?: ModifierType;
    generation?: "prefix" | "suffix";
  } = {},
): ParsedModifier {
  const refs = Array.isArray(statRefs) ? statRefs : [statRefs];
  return {
    info: {
      type: opts.type ?? ModifierType.Explicit,
      tier: opts.tier,
      generation: opts.generation,
      tags: [],
    },
    stats: refs.map((ref) => ({
      stat: { ref, better: 1, matchers: [{ string: ref }] },
      translation: { string: ref },
    })) as unknown as ParsedModifier["stats"],
  };
}

function makeItem(
  category: ItemCategory,
  mods: ParsedModifier[],
  overrides: Partial<Parameters<typeof createVirtualItem>[0]> = {},
) {
  return createVirtualItem({
    info: {
      name: "Test Item",
      refName: "Test Item",
      namespace: "ITEM",
      craftable: true,
    } as never,
    category,
    rarity: ItemRarity.Rare,
    itemLevel: 82,
    newMods: mods,
    ...overrides,
  });
}

function makeConfig(
  gateOverrides: Partial<ReturnType<typeof createDefaultGateConfig>> = {},
) {
  return {
    gate: { ...createDefaultGateConfig(), ...gateOverrides },
    wantedMods: createDefaultWantedMods(),
  };
}

describe("evaluateItemTriage", () => {
  it("flags 2x T1 wanted mods as CHECK", () => {
    const item = makeItem(ItemCategory.Helmet, [
      makeMod("# to maximum Life", { tier: 1, generation: "prefix" }),
      makeMod("#% to Fire Resistance", { tier: 1, generation: "suffix" }),
      makeMod("# to Light Radius", { tier: 3, generation: "suffix" }),
    ]);
    const res = evaluateItemTriage(item, makeConfig());
    expect(res?.verdict).toBe("CHECK");
    expect(res?.matchedMods).toHaveLength(2);
  });

  it("flags 1x chase T1 mod as CHECK and respects enableChaseOverride=false", () => {
    const boots = makeItem(ItemCategory.Boots, [
      makeMod("#% increased Movement Speed", { tier: 1, generation: "prefix" }),
      makeMod("# to Light Radius", { tier: 4, generation: "suffix" }),
    ]);
    expect(evaluateItemTriage(boots, makeConfig())?.verdict).toBe("CHECK");
    expect(
      evaluateItemTriage(
        boots,
        makeConfig({ enableChaseOverride: false }),
      )?.verdict,
    ).toBe("CRAFT");

    const amulet = makeItem(ItemCategory.Amulet, [
      makeMod("# to Level of all Projectile Skills", {
        tier: 1,
        generation: "suffix",
      }),
    ]);
    expect(evaluateItemTriage(amulet, makeConfig())?.verdict).toBe("CHECK");

    const bow = makeItem(ItemCategory.Bow, [
      makeMod("#% increased Physical Damage", {
        tier: 1,
        generation: "prefix",
      }),
    ]);
    expect(evaluateItemTriage(bow, makeConfig())?.verdict).toBe("CHECK");
  });

  it("flags 3x T2 wanted mods as CHECK when checkT2FallbackCount=3", () => {
    const ring = makeItem(ItemCategory.Ring, [
      makeMod("# to maximum Life", { tier: 2, generation: "prefix" }),
      makeMod("#% to Fire Resistance", { tier: 2, generation: "suffix" }),
      makeMod("#% to Cold Resistance", { tier: 2, generation: "suffix" }),
    ]);
    expect(evaluateItemTriage(ring, makeConfig())?.verdict).toBe("CHECK");
    expect(
      evaluateItemTriage(ring, makeConfig({ checkT2FallbackCount: 0 }))?.verdict,
    ).toBe("SELL");
  });

  it("flags 1x T1 wanted mod + open affix on modifiable rare as CRAFT", () => {
    const gloves = makeItem(ItemCategory.Gloves, [
      makeMod("# to maximum Life", { tier: 1, generation: "prefix" }),
      makeMod("# to Light Radius", { tier: 4, generation: "suffix" }),
    ]);
    const res = evaluateItemTriage(gloves, makeConfig());
    expect(res?.verdict).toBe("CRAFT");
    expect(res?.openPrefixes).toBe(2);
    expect(res?.openSuffixes).toBe(2);
  });

  it("flags 1x T1 wanted mod on full 6-affix rare as SELL when craftRequireOpenAffix=true", () => {
    const armour = makeItem(ItemCategory.BodyArmour, [
      makeMod("# to maximum Life", { tier: 1, generation: "prefix" }),
      makeMod("# to Armour", { tier: 5, generation: "prefix" }),
      makeMod("# to Evasion Rating", { tier: 5, generation: "prefix" }),
      makeMod("#% increased Stun and Block Recovery", {
        tier: 4,
        generation: "suffix",
      }),
      makeMod("# to Light Radius", { tier: 4, generation: "suffix" }),
      makeMod("#% reduced Attribute Requirements", {
        tier: 4,
        generation: "suffix",
      }),
    ]);
    expect(evaluateItemTriage(armour, makeConfig())?.verdict).toBe("SELL");
    expect(
      evaluateItemTriage(
        armour,
        makeConfig({ craftRequireOpenAffix: false }),
      )?.verdict,
    ).toBe("CRAFT");
  });

  it("flags corrupted 1x T1 rare as SELL (unmodifiable)", () => {
    const helmet = makeItem(
      ItemCategory.Helmet,
      [makeMod("# to maximum Life", { tier: 1, generation: "prefix" })],
      { isCorrupted: {} },
    );
    const res = evaluateItemTriage(helmet, makeConfig());
    expect(res?.verdict).toBe("SELL");
    expect(res?.reasons).toContain("Unmodifiable");
  });

  it("flags fractured T2 wanted mod on modifiable rare as CRAFT", () => {
    const ring = makeItem(ItemCategory.Ring, [
      makeMod("#% to Chaos Resistance", {
        tier: 2,
        type: ModifierType.Fractured,
        generation: "suffix",
      }),
    ]);
    const res = evaluateItemTriage(ring, makeConfig());
    expect(res?.verdict).toBe("CRAFT");
    expect(res?.matchedMods[0].fractured).toBe(true);
  });

  it("flags magic item with 1x T1 wanted mod as CRAFT", () => {
    const gloves = makeItem(
      ItemCategory.Gloves,
      [makeMod("#% increased Attack Speed", { tier: 1, generation: "suffix" })],
      { rarity: ItemRarity.Magic },
    );
    expect(evaluateItemTriage(gloves, makeConfig())?.verdict).toBe("CRAFT");
  });

  it("counts hybrid modifiers only once", () => {
    const bow = makeItem(ItemCategory.Bow, [
      makeMod(["#% increased Physical Damage", "# to Accuracy Rating"], {
        tier: 2,
        generation: "prefix",
      }),
    ]);
    const res = evaluateItemTriage(
      bow,
      makeConfig({ enableChaseOverride: false, checkMaxTier: 2 }),
    );
    expect(res?.matchedMods).toHaveLength(1);
  });

  it("enforces minItemLevel gate", () => {
    const boots = makeItem(
      ItemCategory.Boots,
      [makeMod("#% increased Movement Speed", { tier: 1, generation: "prefix" })],
      { itemLevel: 70 },
    );
    const res = evaluateItemTriage(boots, makeConfig({ minItemLevel: 81 }));
    expect(res?.verdict).toBe("SELL");
    expect(res?.reasons[0]).toBe("ilvl < 81");
  });

  it("handles uniques, unidentified, normal white gear, and non-gear", () => {
    const uniq = makeItem(ItemCategory.Belt, [], { rarity: ItemRarity.Unique });
    expect(evaluateItemTriage(uniq, makeConfig())?.verdict).toBe("CHECK");
    expect(
      evaluateItemTriage(uniq, makeConfig({ skipUniques: true })),
    ).toBeNull();

    const unid = makeItem(ItemCategory.Ring, [], { isUnidentified: true });
    expect(evaluateItemTriage(unid, makeConfig())?.verdict).toBe("UNID");

    const normal = makeItem(ItemCategory.Boots, [], {
      rarity: ItemRarity.Normal,
    });
    expect(evaluateItemTriage(normal, makeConfig())).toBeNull();

    const currency = makeItem(ItemCategory.Currency, []);
    expect(evaluateItemTriage(currency, makeConfig())).toBeNull();

    const waystone = makeItem(ItemCategory.Waystone, []);
    expect(evaluateItemTriage(waystone, makeConfig())).toBeNull();
  });

  it("differentiates Strict vs Balanced vs League Start presets", () => {
    const helm = makeItem(ItemCategory.Helmet, [
      makeMod("# to maximum Life", { tier: 3, generation: "prefix" }),
      makeMod("#% to Fire Resistance", { tier: 3, generation: "suffix" }),
    ]);
    expect(
      evaluateItemTriage(helm, makeConfig(TRIAGE_PRESETS.strict.gate))?.verdict,
    ).toBe("SELL");
    expect(
      evaluateItemTriage(helm, makeConfig(TRIAGE_PRESETS.balanced.gate))
        ?.verdict,
    ).toBe("SELL");
    expect(
      evaluateItemTriage(helm, makeConfig(TRIAGE_PRESETS.leagueStart.gate))
        ?.verdict,
    ).toBe("CHECK");
  });
});
