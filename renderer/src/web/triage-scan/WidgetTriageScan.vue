<template>
  <div
    v-if="scanActive || holdActive"
    class="pointer-events-none fixed inset-0 select-none overflow-hidden"
    style="z-index: 50"
  >
    <!-- Top-center Scan Mode status pill -->
    <div v-if="scanActive" class="absolute left-1/2 top-3 -translate-x-1/2">
      <div
        class="flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold shadow-lg"
        :class="
          scanPaused
            ? 'border-yellow-500 text-yellow-300'
            : 'border-green-500 text-green-300'
        "
        style="
          background-color: rgba(8, 10, 14, 0.94);
          box-shadow: 0 4px 14px rgba(0, 0, 0, 0.85);
        "
      >
        <span
          class="inline-block h-2 w-2 rounded-full"
          :class="
            scanPaused
              ? 'bg-yellow-400'
              : 'animate-pulse bg-green-400'
          "
        />
        <span>{{ scanPaused ? "SCAN PAUSED" : "SCAN ON" }}</span>
        <span
          v-if="inHideout"
          class="rounded bg-gray-800 px-1.5 py-0.5 text-[10px] font-medium text-green-300"
        >
          HIDEOUT
        </span>
        <span v-if="pauseLabel" class="font-normal text-yellow-200">
          · {{ pauseLabel }}
        </span>
        <span
          v-if="config.toggleKey"
          class="rounded bg-gray-800 px-1.5 py-0.5 font-mono text-[10px] text-gray-300"
        >
          {{ config.toggleKey }}
        </span>
        <span
          v-if="!scanPaused"
          class="rounded bg-gray-800 px-1.5 py-0.5 font-mono text-[10px] text-gray-400"
        >
          Esc
        </span>
      </div>
    </div>

    <!-- Verdict Badge (Cursor or Pinned Gamepad HUD) -->
    <div
      v-if="badgeVisible && result"
      class="absolute rounded border border-l-4 px-2.5 py-1.5"
      :class="badgeContainerClass"
      :style="badgeStyle"
      style="
        background-color: rgba(6, 8, 12, 0.96);
        box-shadow: 0 4px 16px rgba(0, 0, 0, 0.85);
      "
    >
      <template v-if="result.kind === 'map' && mapBadgeMeta">
        <div
          v-if="isPinnedMode"
          class="mb-1 flex items-center justify-between gap-3 text-[11px] leading-tight text-gray-300"
        >
          <span class="truncate font-semibold text-gray-100">
            {{ result.itemName }}
          </span>
          <span class="shrink-0 font-mono text-[10px] text-gray-400">
            Profile {{ profileRoman(result.profile) }}
          </span>
        </div>
        <div class="flex items-center gap-2.5">
          <span
            class="flex h-7 w-7 shrink-0 items-center justify-center rounded text-sm"
            :class="mapBadgeMeta.tileBg"
          >
            <i :class="mapBadgeMeta.icon" />
          </span>
          <div class="min-w-0">
            <div class="flex items-baseline gap-2 leading-tight">
              <span
                class="font-extrabold tracking-wide"
                :class="[
                  mapBadgeMeta.labelClass,
                  isPinnedMode ? 'text-sm' : 'text-xs',
                ]"
              >
                {{ mapBadgeMeta.label }}
              </span>
              <span
                v-if="result.reasons.length"
                class="truncate text-[11px] font-medium"
                :class="mapBadgeMeta.reasonClass"
              >
                {{ result.reasons.join(" · ") }}
              </span>
            </div>
          </div>
        </div>
        <div
          v-if="config.showModDetails && result.flaggedMods.length"
          class="mt-1.5 flex flex-col gap-1"
        >
          <div
            v-for="(mod, idx) of result.flaggedMods"
            :key="`${mod.matcher}-${idx}`"
            class="flex items-center gap-1.5 rounded px-1.5 py-0.5 text-[10px] font-medium leading-tight"
            :class="mapModClasses(mod)"
          >
            <i class="w-3.5 shrink-0 text-center" :class="mapModIcon(mod)" />
            <span class="truncate">{{ mod.text }}</span>
          </div>
        </div>
      </template>

      <template v-else-if="result.kind === 'price' && priceBadgeMeta">
        <div
          v-if="isPinnedMode"
          class="mb-0.5 flex items-center justify-between gap-3 text-[11px] leading-tight text-gray-300"
        >
          <span class="truncate font-semibold text-gray-100">
            {{ result.itemName }}
          </span>
          <span class="shrink-0 font-mono text-[10px] text-gray-400">
            poe.ninja
          </span>
        </div>
        <div class="flex flex-wrap items-center gap-2 leading-tight">
          <div
            class="flex items-center gap-1 font-extrabold"
            :class="[
              priceBadgeMeta.valueClass,
              isPinnedMode ? 'text-base' : 'text-sm',
            ]"
          >
            <span>{{ result.unitText }}</span>
            <img
              :src="currencyIconPath(result.unitCurrency)"
              class="h-4 w-4 object-contain"
              :alt="currencyAbbrev(result.unitCurrency)"
            />
            <span class="text-[11px] font-semibold opacity-80">
              {{ currencyAbbrev(result.unitCurrency) }}
            </span>
          </div>
          <span
            v-if="
              result.stackCount && result.stackText && result.stackCurrency
            "
            class="flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-semibold"
            :class="priceBadgeMeta.tagClass"
          >
            <span>×{{ result.stackCount }} = {{ result.stackText }}</span>
            <img
              :src="currencyIconPath(result.stackCurrency)"
              class="h-3.5 w-3.5 object-contain"
              :alt="currencyAbbrev(result.stackCurrency)"
            />
          </span>
          <span
            v-if="result.trend"
            class="text-[11px] font-medium"
            :class="
              result.trend.forecast === 'up'
                ? 'text-green-400'
                : result.trend.forecast === 'down'
                  ? 'text-red-400'
                  : 'text-gray-400'
            "
          >
            {{
              result.trend.forecast === "up"
                ? "↑"
                : result.trend.forecast === "down"
                  ? "↓"
                  : "±"
            }}
            {{ result.trend.text }}
          </span>
        </div>
      </template>

      <template v-else-if="result.kind === 'gear'">
        <div
          v-if="isPinnedMode"
          class="mb-0.5 flex items-center justify-between gap-3 text-[11px] leading-tight text-gray-300"
        >
          <span class="truncate font-semibold text-gray-100">
            {{ result.itemName }}
          </span>
          <span
            v-if="result.verdict !== 'UNID'"
            class="shrink-0 font-mono text-[10px] text-gray-400"
          >
            {{ result.openPrefixes }}P/{{ result.openSuffixes }}S open
          </span>
        </div>
        <div class="flex items-baseline gap-2 leading-tight">
          <span
            class="font-extrabold tracking-wide"
            :class="[verdictClasses.label, isPinnedMode ? 'text-sm' : 'text-xs']"
          >
            {{ result.verdict }}
          </span>
          <span
            v-if="result.reasons.length"
            class="truncate text-[11px] font-medium"
            :class="verdictClasses.reason"
          >
            {{ result.reasons.join(" · ") }}
          </span>
        </div>
        <div
          v-if="config.showModDetails && result.matchedMods.length"
          class="mt-1 flex flex-wrap gap-1"
        >
          <span
            v-for="(mod, idx) of result.matchedMods"
            :key="`${mod.ruleId}-${idx}`"
            class="rounded px-1 py-0.5 text-[10px] font-semibold leading-none"
            :class="modTagClasses(mod)"
          >
            <span v-if="mod.fractured" class="mr-0.5">F</span>
            <span v-if="mod.hasExplicitTier">T{{ mod.tier }} </span>
            {{ mod.label }}
          </span>
        </div>
      </template>
    </div>
  </div>
</template>

<script lang="ts">
import type { WidgetSpec } from "../overlay/interfaces";
import { createDefaultGateConfig, type TriageScanWidget } from "./widget";
import { createDefaultWantedMods } from "./default-wanted-mods";

export default {
  widget: {
    type: "triage-scan",
    instances: "single",
    initInstance: (): TriageScanWidget => {
      return {
        wmId: 0,
        wmType: "triage-scan",
        wmTitle: "",
        wmWants: "hide",
        wmZorder: null,
        wmFlags: ["menu::skip"],
        toggleKey: "Ctrl + Alt + F",
        holdKey: "Alt",
        probeIntervalMs: 180,
        settleMs: 100,
        minMovePx: 14,
        badgeOffsetX: 22,
        badgeOffsetY: -28,
        showModDetails: true,
        showSellBadge: true,
        checkWaystones: true,
        showNinjaPrices: true,
        gamepadAutoPoll: true,
        gamepadPollMs: 350,
        autoEnableInHideout: false,
        autoEnableInTown: false,
        badgePlacement: "auto",
        pinnedAnchor: "top-center",
        pinnedX: 50,
        pinnedY: 12,
        gate: createDefaultGateConfig(),
        wantedMods: createDefaultWantedMods(),
      };
    },
  } satisfies WidgetSpec,
};
</script>

<script setup lang="ts">
import { computed, inject, ref } from "vue";
import { MainProcess } from "@/web/background/IPC";
import { usePoeninja } from "@/web/background/Prices";
import { AppConfig } from "@/web/Config";
import { parseClipboard } from "@/parser";
import type { WidgetManager } from "../overlay/interfaces";
import type { ItemCheckWidget } from "../item-check/widget";
import {
  evaluateItemTriage,
  type MatchedTriageMod,
  type TriageResult,
} from "./evaluate-item";
import {
  evaluateWaystoneMap,
  type MapTriageResult,
  type MatchedMapMod,
} from "./evaluate-map";
import {
  currencyAbbrev,
  currencyIconPath,
  evaluateNinjaPrice,
  type PriceTriageResult,
} from "./evaluate-price";

type OverlayTriageResult =
  | ({ kind: "gear" } & TriageResult)
  | MapTriageResult
  | PriceTriageResult;

const CLEAR_DISTANCE_PX = 48;

const props = defineProps<{
  config: TriageScanWidget;
}>();

const wm = inject<WidgetManager>("wm")!;
const poeNinja = usePoeninja();

const scanActive = ref(false);
const holdActive = ref(false);
const scanPaused = ref(false);
const pauseReason = ref<"focus-lost" | "overlay-active" | undefined>(undefined);
const inHideout = ref(false);
const lastProbeSource = ref<"mouse" | "gamepad">("mouse");
const result = ref<OverlayTriageResult | null>(null);
const anchorPos = ref<{ x: number; y: number } | null>(null);

props.config.wmWants = "hide";

MainProcess.onEvent("MAIN->CLIENT::triage-scan-state", (e) => {
  const wasHold = holdActive.value;
  scanActive.value = e.active;
  holdActive.value = Boolean(e.holdActive);
  scanPaused.value = e.paused;
  pauseReason.value = e.pauseReason;
  if (e.inHideout !== undefined) {
    inHideout.value = e.inHideout;
  }
  if (e.active || e.holdActive) {
    if (props.config.showNinjaPrices) {
      poeNinja.queuePricesFetch();
    }
    if ((e.paused && !e.holdActive) || (wasHold && !e.holdActive && !e.active)) {
      result.value = null;
    }
    if (props.config.wmWants !== "show") {
      wm.show(props.config.wmId);
    }
  } else {
    result.value = null;
    anchorPos.value = null;
    wm.hide(props.config.wmId);
  }
});

MainProcess.onEvent("MAIN->CLIENT::item-text", (e) => {
  if (
    e.target !== "triage-scan" ||
    (!scanActive.value && !holdActive.value)
  ) {
    return;
  }

  anchorPos.value = e.position;
  lastProbeSource.value = e.probeSource ?? "mouse";
  const parsed = parseClipboard(e.clipboard).unwrapOr(null);
  if (!parsed) {
    result.value = null;
    return;
  }
  if (props.config.checkWaystones) {
    const mapConfig = AppConfig<ItemCheckWidget>("item-check")?.maps;
    if (mapConfig) {
      const mapHit = evaluateWaystoneMap(parsed, mapConfig);
      if (mapHit) {
        result.value = mapHit;
        return;
      }
    }
  }
  if (props.config.showNinjaPrices) {
    poeNinja.queuePricesFetch();
    const priceHit = evaluateNinjaPrice(parsed, poeNinja);
    if (priceHit) {
      result.value = priceHit;
      return;
    }
  }
  const gearHit = evaluateItemTriage(parsed, props.config);
  result.value = gearHit ? { kind: "gear", ...gearHit } : null;
});

MainProcess.onEvent("MAIN->CLIENT::triage-probe-empty", () => {
  result.value = null;
});

const isPinnedMode = computed(() => {
  if (props.config.badgePlacement === "pinned") return true;
  if (props.config.badgePlacement === "cursor") return false;
  return lastProbeSource.value === "gamepad";
});

MainProcess.onEvent("MAIN->CLIENT::triage-cursor-move", (e) => {
  if (isPinnedMode.value || holdActive.value) return;
  if (!anchorPos.value || !result.value) return;
  const dist = Math.hypot(
    e.position.x - anchorPos.value.x,
    e.position.y - anchorPos.value.y,
  );
  if (dist > CLEAR_DISTANCE_PX) {
    result.value = null;
  }
});

const pauseLabel = computed(() => {
  if (!scanPaused.value) return "";
  if (pauseReason.value === "overlay-active") return "overlay";
  if (pauseReason.value === "focus-lost") return "unfocused";
  return "";
});

const badgeVisible = computed(() => {
  if ((!scanActive.value && !holdActive.value) || !result.value) {
    return false;
  }
  if (scanPaused.value && !holdActive.value) {
    return false;
  }
  if (!isPinnedMode.value && !anchorPos.value) {
    return false;
  }
  if (
    result.value.kind === "gear" &&
    result.value.verdict === "SELL" &&
    !props.config.showSellBadge
  ) {
    return false;
  }
  return true;
});

const mapBadgeMeta = computed(() => {
  if (result.value?.kind !== "map") return null;
  switch (result.value.verdict) {
    case "MAP_DANGER":
      return {
        container: "border-red-500",
        tileBg: "bg-red-700 text-white",
        icon: "fas fa-skull-crossbones",
        label: "DANGER",
        labelClass: "text-red-400",
        reasonClass: "text-gray-200",
      };
    case "MAP_WARN":
      return {
        container: "border-orange-500",
        tileBg: "bg-orange-600 text-white",
        icon: "fas fa-exclamation-triangle",
        label: "WARN",
        labelClass: "text-orange-400",
        reasonClass: "text-gray-200",
      };
    case "MAP_SAFE":
      return {
        container: "border-green-500",
        tileBg: "bg-green-700 text-white",
        icon: "fas fa-check",
        label: "SAFE",
        labelClass: "text-green-400",
        reasonClass: "text-gray-200",
      };
    default:
      return {
        container: "border-gray-500",
        tileBg: "bg-gray-700 text-gray-200",
        icon: "fas fa-question",
        label: "UNID",
        labelClass: "text-gray-300",
        reasonClass: "text-gray-400",
      };
  }
});

const verdictClasses = computed(() => {
  if (result.value?.kind !== "gear") {
    return {
      container: "border-gray-500",
      label: "text-gray-300",
      reason: "text-gray-400",
    };
  }
  switch (result.value.verdict) {
    case "CHECK":
      return {
        container: "border-green-500",
        label: "text-green-400",
        reason: "text-gray-200",
      };
    case "CRAFT":
      return {
        container: "border-yellow-500",
        label: "text-yellow-400",
        reason: "text-gray-200",
      };
    case "SELL":
      return {
        container: "border-red-500",
        label: "text-red-400",
        reason: "text-gray-300",
      };
    default:
      return {
        container: "border-gray-500",
        label: "text-gray-300",
        reason: "text-gray-400",
      };
  }
});

const priceBadgeMeta = computed(() => {
  if (result.value?.kind !== "price") return null;
  switch (result.value.tier) {
    case "high":
      return {
        container: "border-yellow-400",
        valueClass: "text-yellow-300",
        tagClass: "bg-yellow-900 text-yellow-200 border border-yellow-500",
      };
    case "medium":
      return {
        container: "border-green-500",
        valueClass: "text-green-300",
        tagClass: "bg-green-900 text-green-200 border border-green-600",
      };
    default:
      return {
        container: "border-blue-500",
        valueClass: "text-gray-100",
        tagClass: "bg-gray-800 text-gray-300 border border-gray-600",
      };
  }
});

const badgeContainerClass = computed(() => {
  if (result.value?.kind === "map" && mapBadgeMeta.value) {
    return mapBadgeMeta.value.container;
  }
  if (result.value?.kind === "price" && priceBadgeMeta.value) {
    return priceBadgeMeta.value.container;
  }
  return verdictClasses.value.container;
});

const badgeStyle = computed(() => {
  if (isPinnedMode.value) {
    const base = { minWidth: "15rem", maxWidth: "24rem" };
    switch (props.config.pinnedAnchor) {
      case "top-left":
        return { ...base, left: "1.5rem", top: "3.5rem" };
      case "top-right":
        return { ...base, right: "1.5rem", top: "3.5rem" };
      case "bottom-center":
        return {
          ...base,
          left: "50%",
          bottom: "4.5rem",
          transform: "translateX(-50%)",
        };
      case "custom":
        return {
          ...base,
          left: `${props.config.pinnedX}%`,
          top: `${props.config.pinnedY}%`,
          transform: "translate(-50%, -50%)",
        };
      case "top-center":
      default:
        return {
          ...base,
          left: "50%",
          top: "3.25rem",
          transform: "translateX(-50%)",
        };
    }
  }

  const isMap = result.value?.kind === "map";
  const pos = anchorPos.value ?? { x: 0, y: 0 };
  const rawLeft = pos.x - window.screenX + props.config.badgeOffsetX;
  const rawTop = pos.y - window.screenY + props.config.badgeOffsetY;
  const maxLeft = Math.max(8, wm.size.value.width - (isMap ? 360 : 260));
  const maxTop = Math.max(8, wm.size.value.height - 80);
  return {
    maxWidth: isMap ? "22rem" : "19rem",
    left: `${Math.min(Math.max(8, rawLeft), maxLeft)}px`,
    top: `${Math.min(Math.max(8, rawTop), maxTop)}px`,
  };
});

function profileRoman(profile: number): string {
  return ["I", "II", "III"][profile - 1] ?? String(profile);
}

function mapModClasses(mod: MatchedMapMod): string {
  if (mod.decision === "d") {
    return "bg-red-900 text-red-100 border border-red-600";
  }
  if (mod.decision === "w") {
    return "bg-orange-900 text-orange-100 border border-orange-600";
  }
  return "bg-green-900 text-green-100 border border-green-600";
}

function mapModIcon(mod: MatchedMapMod): string {
  if (mod.decision === "d") return "fas fa-skull-crossbones";
  if (mod.decision === "w") return "fas fa-exclamation-triangle";
  return "fas fa-check";
}

function modTagClasses(mod: MatchedTriageMod) {
  if (mod.chase && mod.tier === 1) {
    return "bg-yellow-500 text-black";
  }
  if (mod.tier === 1) {
    return "bg-green-900 text-green-200 border border-green-500";
  }
  if (mod.tier === 2) {
    return "bg-yellow-900 text-yellow-200 border border-yellow-600";
  }
  return "bg-gray-800 text-gray-300 border border-gray-600";
}
</script>
