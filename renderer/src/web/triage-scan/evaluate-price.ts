import { ItemRarity, type ParsedItem } from "@/parser";
import { displayRounding, type CurrencyValue } from "@/web/background/Prices";
import {
  getDetailsId,
  isValuableBasetype,
} from "../price-check/trends/getDetailsId";

export type PriceValueTier = "high" | "medium" | "low";

export interface PriceTriageTrend {
  forecast: "up" | "down" | "const";
  text: string;
}

export interface PriceTriageResult {
  kind: "price";
  itemName: string;
  itemIcon?: string;
  unitText: string;
  unitCurrency: CurrencyValue["currency"];
  stackCount?: number;
  stackText?: string;
  stackCurrency?: CurrencyValue["currency"];
  trend?: PriceTriageTrend;
  tier: PriceValueTier;
  isUnique: boolean;
}

export interface NinjaPriceLookup {
  findPriceByQuery: (query: {
    ns: string;
    name: string;
    variant?: string;
  }) => {
    primaryValue: number;
    sparkline?: { data?: Array<number | null> };
  } | null;
  autoCurrency: (
    value: number | [number, number],
    coreOnly?: boolean,
  ) => CurrencyValue;
}

export function currencyAbbrev(currency: CurrencyValue["currency"]): string {
  switch (currency) {
    case "div":
      return "div";
    case "exalted":
      return "ex";
    case "chaos":
      return "c";
  }
}

export function currencyIconPath(currency: CurrencyValue["currency"]): string {
  switch (currency) {
    case "div":
      return "/images/divine.png";
    case "exalted":
      return "/images/exa.png";
    case "chaos":
      return "/images/chaos.png";
  }
}

function computeTrend(
  graphPoints?: Array<number | null>,
): PriceTriageTrend | undefined {
  if (!graphPoints) return undefined;
  const points = graphPoints.filter((p): p is number => p != null);
  if (points.length < 2) return undefined;

  let forecast: "up" | "down" | "const" = "const";
  if (points.length === 7) {
    if (
      points.filter((p) => p > 0).length >= 4 ||
      points.slice(4).every((p) => p > 0)
    ) {
      forecast = "up";
    } else if (
      points.filter((p) => p < 0).length >= 4 ||
      points.slice(4).every((p) => p < 0)
    ) {
      forecast = "down";
    }
  }

  const mean = points.reduce((a, b) => a + b, 0) / points.length;
  const changeVal = Math.sqrt(
    points.map((x) => Math.pow(x - mean, 2)).reduce((a, b) => a + b, 0) /
      (points.length - 1),
  );
  const rounded = Math.round(changeVal * 2);
  if (forecast === "const" && rounded === 0) {
    return undefined;
  }

  return {
    forecast,
    text: `${rounded}%`,
  };
}

export function evaluateNinjaPrice(
  item: ParsedItem,
  lookup: NinjaPriceLookup,
): PriceTriageResult | null {
  if (item.isUnidentified) return null;
  if (isValuableBasetype(item)) return null;

  const detailsId = getDetailsId(item);
  if (!detailsId) return null;

  const entry = lookup.findPriceByQuery(detailsId);
  if (!entry) return null;

  const isDivineOrb = item.info.refName === "Divine Orb";
  const unitPrice = lookup.autoCurrency(entry.primaryValue, isDivineOrb);
  const isStackable = item.stackSize != null;
  const unitText = displayRounding(unitPrice.min, isStackable);

  let stackCount: number | undefined;
  let stackText: string | undefined;
  let stackCurrency: CurrencyValue["currency"] | undefined;
  let stackPrice: CurrencyValue | undefined;

  if (item.stackSize && item.stackSize.value > 1) {
    stackPrice = lookup.autoCurrency(
      entry.primaryValue * item.stackSize.value,
      isDivineOrb,
    );
    stackCount = item.stackSize.value;
    stackText = displayRounding(stackPrice.min, false);
    stackCurrency = stackPrice.currency;
  }

  let tier: PriceValueTier;
  if (unitPrice.currency === "div" || stackCurrency === "div" || isDivineOrb) {
    tier = "high";
  } else if (unitPrice.min >= 10 || (stackPrice != null && stackPrice.min >= 10)) {
    tier = "medium";
  } else {
    tier = "low";
  }

  return {
    kind: "price",
    itemName: item.info.name || item.info.refName,
    itemIcon:
      item.info.icon && item.info.icon !== "%NOT_FOUND%"
        ? item.info.icon
        : undefined,
    unitText,
    unitCurrency: unitPrice.currency,
    stackCount,
    stackText,
    stackCurrency,
    trend: computeTrend(entry.sparkline?.data),
    tier,
    isUnique: item.rarity === ItemRarity.Unique,
  };
}
