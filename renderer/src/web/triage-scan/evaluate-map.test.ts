import { describe, expect, it } from "vitest";
import { ItemCategory, ItemRarity } from "@/parser";
import { createVirtualItem } from "@/parser/ParsedItem";
import type { MapCheckConfig } from "../map-check/common";
import type { PreparedStat } from "../map-check/prepare-map-stats";
import {
  evaluateWaystoneMap,
  formatMapModText,
  isWaystoneItem,
} from "./evaluate-map";

function makeMapItem(
  overrides: Partial<Parameters<typeof createVirtualItem>[0]> = {},
) {
  return createVirtualItem({
    info: {
      name: "Waystone (Tier 15)",
      refName: "Waystone (Tier 15)",
      namespace: "ITEM",
      map: { tier: 15 },
    } as never,
    category: ItemCategory.Map,
    rarity: ItemRarity.Rare,
    mapTier: 15,
    isUnidentified: false,
    ...overrides,
  });
}

function makeMapConfig(
  selectedStats: MapCheckConfig["selectedStats"],
  profile = 1,
): MapCheckConfig {
  return {
    profile,
    showNewStats: false,
    selectedStats,
  };
}

describe("evaluateWaystoneMap", () => {
  it("returns MAP_DANGER when any mod is danger, overriding warn and good", () => {
    const item = makeMapItem();
    const config = makeMapConfig([
      { matcher: "Monsters reflect #% of Physical Damage", decision: "d--" },
      { matcher: "#% maximum Player Resistances", decision: "w--" },
      { matcher: "Area contains two Unique Bosses", decision: "g--" },
    ]);
    const stats: PreparedStat[] = [
      { matcher: "Area contains two Unique Bosses" },
      { matcher: "#% maximum Player Resistances", roll: -12 },
      { matcher: "Monsters reflect #% of Physical Damage", roll: 18 },
    ];

    const res = evaluateWaystoneMap(item, config, stats);
    expect(res?.verdict).toBe("MAP_DANGER");
    expect(res?.dangerCount).toBe(1);
    expect(res?.warningCount).toBe(1);
    expect(res?.goodCount).toBe(1);
    expect(res?.reasons).toEqual(["T15", "1 danger", "1 warn"]);
    expect(res?.flaggedMods.map((m) => m.decision)).toEqual(["d", "w", "g"]);
    expect(res?.flaggedMods[0].text).toBe(
      "Monsters reflect 18% of Physical Damage",
    );
  });

  it("returns MAP_WARN when any mod is warning and none is danger", () => {
    const item = makeMapItem();
    const config = makeMapConfig([
      { matcher: "#% maximum Player Resistances", decision: "w--" },
      { matcher: "Area contains two Unique Bosses", decision: "g--" },
    ]);
    const stats: PreparedStat[] = [
      { matcher: "#% maximum Player Resistances", roll: -8 },
      { matcher: "Area contains two Unique Bosses" },
    ];

    const res = evaluateWaystoneMap(item, config, stats);
    expect(res?.verdict).toBe("MAP_WARN");
    expect(res?.dangerCount).toBe(0);
    expect(res?.warningCount).toBe(1);
    expect(res?.goodCount).toBe(1);
    expect(res?.reasons).toEqual(["T15", "1 warn"]);
  });

  it("returns MAP_SAFE when no mod is on warning or danger list", () => {
    const whiteMap = makeMapItem({ rarity: ItemRarity.Normal });
    const config = makeMapConfig([
      { matcher: "Monsters reflect #% of Physical Damage", decision: "d--" },
      { matcher: "Area contains two Unique Bosses", decision: "g--" },
      { matcher: "Monsters deal #% extra Damage as Fire", decision: "s--" },
    ]);

    expect(evaluateWaystoneMap(whiteMap, config, [])?.verdict).toBe("MAP_SAFE");
    expect(evaluateWaystoneMap(whiteMap, config, [])?.reasons).toEqual([
      "T15",
      "Clean",
    ]);

    const cleanRare = makeMapItem();
    const neutralStats: PreparedStat[] = [
      { matcher: "Unlisted map mod", roll: 20 },
      { matcher: "Monsters deal #% extra Damage as Fire", roll: 30 },
    ];
    expect(evaluateWaystoneMap(cleanRare, config, neutralStats)?.verdict).toBe(
      "MAP_SAFE",
    );

    const goodStats: PreparedStat[] = [
      { matcher: "Area contains two Unique Bosses" },
    ];
    const goodRes = evaluateWaystoneMap(cleanRare, config, goodStats);
    expect(goodRes?.verdict).toBe("MAP_SAFE");
    expect(goodRes?.goodCount).toBe(1);
    expect(goodRes?.reasons).toEqual(["T15", "Clean", "1 good"]);
  });

  it("returns UNID for unidentified waystones instead of MAP_SAFE", () => {
    const unid = makeMapItem({ isUnidentified: true });
    const res = evaluateWaystoneMap(unid, makeMapConfig([]), []);
    expect(res?.verdict).toBe("UNID");
    expect(res?.reasons).toEqual(["T15", "Unidentified"]);
  });

  it("respects the active Map Check profile (I, II, III)", () => {
    const item = makeMapItem();
    const stats: PreparedStat[] = [
      { matcher: "#% maximum Player Resistances", roll: -10 },
    ];
    const selected = [
      { matcher: "#% maximum Player Resistances", decision: "dw-" },
    ];

    expect(
      evaluateWaystoneMap(item, makeMapConfig(selected, 1), stats)?.verdict,
    ).toBe("MAP_DANGER");
    expect(
      evaluateWaystoneMap(item, makeMapConfig(selected, 2), stats)?.verdict,
    ).toBe("MAP_WARN");
    expect(
      evaluateWaystoneMap(item, makeMapConfig(selected, 3), stats)?.verdict,
    ).toBe("MAP_SAFE");
  });

  it("matches both ItemCategory.Map and ItemCategory.Waystone, skips uniques and gear", () => {
    expect(isWaystoneItem(makeMapItem({ category: ItemCategory.Map }))).toBe(
      true,
    );
    expect(
      isWaystoneItem(makeMapItem({ category: ItemCategory.Waystone })),
    ).toBe(true);
    expect(isWaystoneItem(makeMapItem({ rarity: ItemRarity.Unique }))).toBe(
      false,
    );
    expect(isWaystoneItem(makeMapItem({ category: ItemCategory.Boots }))).toBe(
      false,
    );
    expect(
      evaluateWaystoneMap(
        makeMapItem({ rarity: ItemRarity.Unique }),
        makeMapConfig([]),
        [],
      ),
    ).toBeNull();
    expect(
      evaluateWaystoneMap(
        makeMapItem({ category: ItemCategory.Boots }),
        makeMapConfig([]),
        [],
      ),
    ).toBeNull();
  });

  it("formats # placeholders with numeric rolls", () => {
    expect(formatMapModText("Monsters deal +#% extra Fire Damage", 35)).toBe(
      "Monsters deal +35% extra Fire Damage",
    );
    expect(
      formatMapModText(
        "Jogadores têm -#% de recuperação de vida e de escudo de energia",
        36,
      ),
    ).toBe(
      "Jogadores têm -36% de recuperação de vida e de escudo de energia",
    );
    expect(formatMapModText("#% maximum Player Resistances", -12)).toBe(
      "-12% maximum Player Resistances",
    );
    expect(formatMapModText("Area contains two Unique Bosses")).toBe(
      "Area contains two Unique Bosses",
    );
  });
});
