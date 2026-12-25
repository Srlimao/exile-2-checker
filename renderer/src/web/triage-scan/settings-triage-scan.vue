<template>
  <div class="max-w-2xl space-y-4 p-3 text-sm">
    <!-- Hotkeys & Quick Presets -->
    <div class="space-y-2 rounded bg-gray-900/70 p-3">
      <div class="flex items-center justify-between gap-2">
        <div>
          <div class="font-semibold text-gray-100">
            {{ t("triage_scan.toggle_key") }}
          </div>
          <div class="text-xs text-gray-400">
            {{ t("triage_scan.toggle_hint") }}
          </div>
        </div>
        <hotkey-input v-model="widget.toggleKey" class="w-44" />
      </div>
      <div class="flex items-center justify-between gap-2 border-t border-gray-800 pt-2">
        <div>
          <div class="font-semibold text-gray-100">
            {{ t("triage_scan.hold_key") }}
          </div>
          <div class="text-xs text-gray-400">
            {{ t("triage_scan.hold_hint") }}
          </div>
        </div>
        <hotkey-input v-model="widget.holdKey" single-key class="w-44" />
      </div>
      <div class="flex flex-wrap items-center gap-2 border-t border-gray-800 pt-2">
        <span class="text-xs text-gray-400">{{
          t("triage_scan.presets")
        }}</span>
        <button
          v-for="(preset, key) of TRIAGE_PRESETS"
          :key="key"
          class="rounded border border-gray-600 bg-gray-800 px-2 py-0.5 text-xs text-gray-200 hover:border-blue-400 hover:text-white"
          @click="applyPreset(key)"
        >
          {{ preset.label }}
        </button>
      </div>
    </div>

    <!-- Hideout Auto-Arm & Gamepad HUD Placement -->
    <div class="space-y-3 rounded border border-gray-700 bg-gray-900/70 p-3">
      <div class="text-xs font-bold uppercase tracking-wider text-gray-300">
        Hideout &amp; Gamepad
      </div>
      <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <ui-checkbox v-model="widget.autoEnableInHideout">
          Auto-enable in Hideout (Client.txt)
        </ui-checkbox>
        <ui-checkbox v-model="widget.autoEnableInTown">
          Auto-enable in Town
        </ui-checkbox>
        <ui-checkbox v-model="widget.gamepadAutoPoll">
          Gamepad auto-poll (no mouse move)
        </ui-checkbox>
        <label class="flex items-center justify-between gap-2 text-xs">
          <span class="text-gray-300">Gamepad poll (ms)</span>
          <input
            v-model.number="widget.gamepadPollMs"
            type="number"
            min="150"
            max="1500"
            step="50"
            class="w-20 rounded bg-gray-800 px-2 py-0.5 text-center"
          />
        </label>
      </div>

      <div class="grid grid-cols-1 gap-2 border-t border-gray-800 pt-2 sm:grid-cols-2">
        <label class="flex flex-col gap-1">
          <span class="text-xs text-gray-400">Info Placement</span>
          <select
            v-model="widget.badgePlacement"
            class="rounded bg-gray-800 px-2 py-1 text-xs text-gray-100"
          >
            <option value="auto">Auto (Cursor + Gamepad HUD)</option>
            <option value="pinned">Always Pinned HUD</option>
            <option value="cursor">Always Follow Cursor</option>
          </select>
        </label>
        <div
          v-if="widget.badgePlacement !== 'cursor'"
          class="flex flex-col gap-1"
        >
          <span class="text-xs text-gray-400">Pinned HUD Position</span>
          <div class="flex flex-wrap gap-1">
            <button
              v-for="anchor of PINNED_ANCHORS"
              :key="anchor.id"
              class="rounded border px-2 py-0.5 text-[11px]"
              :class="
                widget.pinnedAnchor === anchor.id
                  ? 'border-green-500 bg-green-900 text-green-200'
                  : 'border-gray-600 bg-gray-800 text-gray-300 hover:border-gray-400'
              "
              @click="widget.pinnedAnchor = anchor.id"
            >
              {{ anchor.label }}
            </button>
          </div>
        </div>
      </div>

      <div
        v-if="
          widget.badgePlacement !== 'cursor' &&
          widget.pinnedAnchor === 'custom'
        "
        class="grid grid-cols-2 gap-3 text-xs"
      >
        <label class="flex items-center gap-2">
          <span class="w-10 text-gray-400">X (%)</span>
          <input
            v-model.number="widget.pinnedX"
            type="range"
            min="0"
            max="100"
            class="flex-1"
          />
          <span class="w-8 text-right font-mono">{{ widget.pinnedX }}</span>
        </label>
        <label class="flex items-center gap-2">
          <span class="w-10 text-gray-400">Y (%)</span>
          <input
            v-model.number="widget.pinnedY"
            type="range"
            min="0"
            max="100"
            class="flex-1"
          />
          <span class="w-8 text-right font-mono">{{ widget.pinnedY }}</span>
        </label>
      </div>
    </div>

    <!-- CHECK / CRAFT Gate Calibration -->
    <div class="grid grid-cols-1 gap-3 md:grid-cols-2">
      <div class="space-y-2 rounded border border-green-700 bg-gray-900 p-3">
        <div class="text-xs font-bold uppercase tracking-wider text-green-400">
          CHECK Gate
        </div>
        <label class="flex items-center justify-between gap-2">
          <span class="text-gray-300">Min wanted mods</span>
          <input
            v-model.number="widget.gate.checkMinWantedCount"
            type="number"
            min="1"
            max="6"
            class="w-16 rounded bg-gray-800 px-2 py-0.5 text-center"
          />
        </label>
        <label class="flex items-center justify-between gap-2">
          <span class="text-gray-300">Max tier (1 = T1 only)</span>
          <select
            v-model.number="widget.gate.checkMaxTier"
            class="w-16 rounded bg-gray-800 px-1 py-0.5 text-center"
          >
            <option :value="1">T1</option>
            <option :value="2">T2</option>
            <option :value="3">T3</option>
            <option :value="4">T4</option>
          </select>
        </label>
        <label class="flex items-center justify-between gap-2">
          <span class="text-gray-300">Fallback × T1–T2 (0 off)</span>
          <input
            v-model.number="widget.gate.checkT2FallbackCount"
            type="number"
            min="0"
            max="6"
            class="w-16 rounded bg-gray-800 px-2 py-0.5 text-center"
          />
        </label>
        <ui-checkbox v-model="widget.gate.enableChaseOverride">
          1× Chase T1 → instant CHECK
        </ui-checkbox>
      </div>

      <div class="space-y-2 rounded border border-yellow-700 bg-gray-900 p-3">
        <div class="text-xs font-bold uppercase tracking-wider text-yellow-400">
          CRAFT Gate
        </div>
        <label class="flex items-center justify-between gap-2">
          <span class="text-gray-300">Min wanted mods</span>
          <input
            v-model.number="widget.gate.craftMinWantedCount"
            type="number"
            min="0"
            max="6"
            class="w-16 rounded bg-gray-800 px-2 py-0.5 text-center"
          />
        </label>
        <label class="flex items-center justify-between gap-2">
          <span class="text-gray-300">Max tier</span>
          <select
            v-model.number="widget.gate.craftMaxTier"
            class="w-16 rounded bg-gray-800 px-1 py-0.5 text-center"
          >
            <option :value="1">T1</option>
            <option :value="2">T2</option>
            <option :value="3">T3</option>
          </select>
        </label>
        <ui-checkbox v-model="widget.gate.craftRequireOpenAffix">
          Require open affix (or Magic)
        </ui-checkbox>
        <ui-checkbox v-model="widget.gate.craftIncludeFractured">
          Wanted Fractured mod → CRAFT
        </ui-checkbox>
      </div>
    </div>

    <!-- General & Scanner Timing -->
    <div class="grid grid-cols-2 gap-x-4 gap-y-2 rounded bg-gray-900/70 p-3 sm:grid-cols-3">
      <label class="flex flex-col gap-0.5">
        <span class="text-xs text-gray-400">Min ilvl (0 = any)</span>
        <input
          v-model.number="widget.gate.minItemLevel"
          type="number"
          min="0"
          max="100"
          class="rounded bg-gray-800 px-2 py-0.5 text-center"
        />
      </label>
      <label class="flex flex-col gap-0.5">
        <span class="text-xs text-gray-400">Probe interval (ms)</span>
        <input
          v-model.number="widget.probeIntervalMs"
          type="number"
          min="80"
          max="1000"
          step="10"
          class="rounded bg-gray-800 px-2 py-0.5 text-center"
        />
      </label>
      <label class="flex flex-col gap-0.5">
        <span class="text-xs text-gray-400">Settle delay (ms)</span>
        <input
          v-model.number="widget.settleMs"
          type="number"
          min="0"
          max="800"
          step="10"
          class="rounded bg-gray-800 px-2 py-0.5 text-center"
        />
      </label>
      <label class="flex flex-col gap-0.5">
        <span class="text-xs text-gray-400">Badge offset X (px)</span>
        <input
          v-model.number="widget.badgeOffsetX"
          type="number"
          class="rounded bg-gray-800 px-2 py-0.5 text-center"
        />
      </label>
      <label class="flex flex-col gap-0.5">
        <span class="text-xs text-gray-400">Badge offset Y (px)</span>
        <input
          v-model.number="widget.badgeOffsetY"
          type="number"
          class="rounded bg-gray-800 px-2 py-0.5 text-center"
        />
      </label>
      <div class="flex flex-col justify-center gap-1 pt-1">
        <ui-checkbox v-model="widget.showSellBadge">Show SELL</ui-checkbox>
        <ui-checkbox v-model="widget.showModDetails">Mod pills</ui-checkbox>
        <ui-checkbox v-model="widget.gate.skipUniques">Skip Uniques</ui-checkbox>
        <ui-checkbox v-model="widget.checkWaystones">Check Waystones (Map Check)</ui-checkbox>
        <ui-checkbox v-model="widget.showNinjaPrices">Show poe.ninja prices (Currency/Uniques)</ui-checkbox>
      </div>
    </div>

    <!-- Wanted Mods Editor -->
    <div class="space-y-2 rounded bg-gray-900/70 p-3">
      <div class="flex flex-wrap items-center gap-2">
        <span class="font-semibold text-gray-100">
          Wanted Mods ({{ widget.wantedMods.length }})
        </span>
        <select
          v-model="slotFilter"
          class="rounded bg-gray-800 px-2 py-0.5 text-xs text-gray-200"
        >
          <option value="all">All slots</option>
          <option
            v-for="s of ALL_SLOT_GROUPS"
            :key="s.id"
            :value="s.id"
          >
            {{ s.label }}
          </option>
        </select>
        <input
          v-model="searchQuery"
          type="text"
          placeholder="Search label or stat..."
          class="min-w-[10rem] flex-1 rounded bg-gray-800 px-2 py-0.5 text-xs"
        />
        <button
          class="rounded border border-gray-600 px-2 py-0.5 text-xs text-gray-300 hover:border-yellow-400 hover:text-yellow-300"
          @click="resetDefaults"
        >
          Reset Defaults
        </button>
      </div>

      <div class="max-h-60 space-y-1 overflow-y-auto pr-1">
        <div
          v-for="rule of filteredRules"
          :key="rule.id"
          class="flex items-center gap-2 rounded bg-gray-800/80 px-2 py-1 text-xs"
        >
          <input v-model="rule.enabled" type="checkbox" class="accent-green-500" />
          <input
            v-model="rule.label"
            class="w-24 rounded bg-gray-900 px-1 py-0.5 text-gray-100"
          />
          <input
            v-model="rule.pattern"
            class="min-w-0 flex-1 rounded bg-gray-900 px-1 py-0.5 font-mono text-[11px] text-gray-300"
          />
          <button
            class="rounded px-1.5 py-0.5 text-[10px] font-bold"
            :class="
              rule.chase
                ? 'bg-yellow-500 text-black'
                : 'bg-gray-700 text-gray-400 hover:text-gray-200'
            "
            title="Chase T1 (instant CHECK)"
            @click="rule.chase = !rule.chase"
          >
            ★
          </button>
          <span class="hidden max-w-[7rem] truncate text-[10px] text-gray-400 sm:inline">
            {{ rule.slots.join(", ") }}
          </span>
          <button
            class="px-1 text-gray-500 hover:text-rose-400"
            title="Remove rule"
            @click="removeRule(rule.id)"
          >
            ✕
          </button>
        </div>
      </div>

      <!-- Add Custom Rule -->
      <div class="flex flex-wrap items-center gap-2 border-t border-gray-800 pt-2 text-xs">
        <input
          v-model="newRuleLabel"
          placeholder="Label (e.g. Cast Spd)"
          class="w-28 rounded bg-gray-800 px-2 py-1"
        />
        <input
          v-model="newRulePattern"
          placeholder="stat.ref substring..."
          class="min-w-[10rem] flex-1 rounded bg-gray-800 px-2 py-1 font-mono"
        />
        <select v-model="newRuleSlot" class="rounded bg-gray-800 px-2 py-1">
          <option
            v-for="s of ALL_SLOT_GROUPS"
            :key="s.id"
            :value="s.id"
          >
            {{ s.label }}
          </option>
        </select>
        <button
          class="rounded bg-green-700 px-2.5 py-1 font-semibold text-white hover:bg-green-600"
          @click="addRule"
        >
          + Add
        </button>
      </div>
    </div>

    <!-- Live Gate Tester -->
    <div class="rounded bg-gray-900/70 p-3">
      <button
        class="flex w-full items-center justify-between text-left text-xs font-semibold text-gray-200"
        @click="testerOpen = !testerOpen"
      >
        <span>Live Gate Tester (paste PoE2 Ctrl+C item text)</span>
        <i :class="testerOpen ? 'fas fa-chevron-up' : 'fas fa-chevron-down'" />
      </button>
      <div v-if="testerOpen" class="mt-2 space-y-2">
        <textarea
          v-model="testItemText"
          rows="5"
          placeholder="Item Class: Boots&#10;Rarity: Rare&#10;..."
          class="w-full rounded bg-black p-2 font-mono text-[11px] text-gray-200"
        />
        <div
          v-if="testItemText.trim()"
          class="rounded border p-2 text-xs"
          :class="testResultClasses"
        >
          <template v-if="testParseError">
            Parse error: {{ testParseError }}
          </template>
          <template v-else-if="!testResult">
            Ignored (non-gear, normal base, or skipped unique)
          </template>
          <template v-else-if="testResult.kind === 'map'">
            <div class="flex items-center gap-2">
              <i :class="mapTestIcon(testResult.verdict)" />
              <span class="font-bold">{{ testResult.verdict.replace("MAP_", "") }}</span>
              <span>{{ testResult.reasons.join(" · ") }}</span>
              <span class="ml-auto text-[10px] opacity-75">
                Profile {{ ["I", "II", "III"][testResult.profile - 1] ?? testResult.profile }}
              </span>
            </div>
            <div v-if="testResult.flaggedMods.length" class="mt-1 flex flex-col gap-0.5">
              <div
                v-for="(m, i) of testResult.flaggedMods"
                :key="i"
                class="flex items-center gap-1.5 text-[10px]"
              >
                <i
                  class="w-3 text-center"
                  :class="
                    m.decision === 'd'
                      ? 'fas fa-skull-crossbones'
                      : m.decision === 'w'
                        ? 'fas fa-exclamation-triangle'
                        : 'fas fa-check'
                  "
                />
                <span>{{ m.text }}</span>
              </div>
            </div>
          </template>
          <template v-else-if="testResult.kind === 'price'">
            <div class="flex flex-wrap items-center gap-2">
              <span class="font-bold">
                {{ testResult.unitText }} {{ currencyAbbrev(testResult.unitCurrency) }}
              </span>
              <span
                v-if="
                  testResult.stackCount &&
                  testResult.stackText &&
                  testResult.stackCurrency
                "
                class="opacity-90"
              >
                ×{{ testResult.stackCount }} = {{ testResult.stackText }}
                {{ currencyAbbrev(testResult.stackCurrency) }}
              </span>
              <span v-if="testResult.trend" class="text-[11px] opacity-85">
                {{
                  testResult.trend.forecast === "up"
                    ? "↑"
                    : testResult.trend.forecast === "down"
                      ? "↓"
                      : "±"
                }}
                {{ testResult.trend.text }} (7d)
              </span>
              <span class="ml-auto text-[10px] opacity-75">poe.ninja</span>
            </div>
          </template>
          <template v-else>
            <div class="flex items-center gap-2">
              <span class="font-bold">{{ testResult.verdict }}</span>
              <span>{{ testResult.reasons.join(" · ") }}</span>
              <span class="ml-auto text-[10px] opacity-75">
                {{ testResult.slot }} · open {{ testResult.openPrefixes }}P/{{
                  testResult.openSuffixes
                }}S
              </span>
            </div>
            <div v-if="testResult.matchedMods.length" class="mt-1 flex flex-wrap gap-1">
              <span
                v-for="(m, i) of testResult.matchedMods"
                :key="i"
                class="rounded bg-gray-800 px-1.5 py-0.5 text-[10px]"
              >
                {{ m.fractured ? "F " : "" }}{{ m.hasExplicitTier ? `T${m.tier} ` : ""
                }}{{ m.label }}{{ m.chase ? " ★" : "" }}
              </span>
            </div>
          </template>
        </div>
      </div>
    </div>
  </div>
</template>

<script lang="ts">
export default {
  name: "triage_scan.name",
};
</script>

<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { parseClipboard } from "@/parser";
import { configProp, findWidget } from "../settings/utils";
import HotkeyInput from "../settings/HotkeyInput.vue";
import UiCheckbox from "@/web/ui/UiCheckbox.vue";
import {
  ALL_SLOT_GROUPS,
  PINNED_ANCHORS,
  TRIAGE_PRESETS,
  type SlotGroup,
  type TriagePresetId,
  type TriageScanWidget,
} from "./widget";
import { usePoeninja } from "@/web/background/Prices";
import { createDefaultWantedMods } from "./default-wanted-mods";
import { evaluateItemTriage, type TriageResult } from "./evaluate-item";
import {
  evaluateWaystoneMap,
  type MapTriageResult,
  type MapTriageVerdict,
} from "./evaluate-map";
import {
  currencyAbbrev,
  evaluateNinjaPrice,
  type PriceTriageResult,
} from "./evaluate-price";
import type { ItemCheckWidget } from "../item-check/widget";

const props = defineProps(configProp());
const { t } = useI18n();
const poeNinja = usePoeninja();

const widget = computed(
  () => findWidget<TriageScanWidget>("triage-scan", props.config)!,
);
const mapConfig = computed(
  () => findWidget<ItemCheckWidget>("item-check", props.config)?.maps,
);

const slotFilter = ref<SlotGroup | "all">("all");
const searchQuery = ref("");
const newRuleLabel = ref("");
const newRulePattern = ref("");
const newRuleSlot = ref<SlotGroup>("any");
const testerOpen = ref(false);
const testItemText = ref("");

const filteredRules = computed(() => {
  const q = searchQuery.value.trim().toLowerCase();
  return widget.value.wantedMods.filter((r) => {
    const slotOk =
      slotFilter.value === "all" ||
      r.slots.includes("any") ||
      r.slots.includes(slotFilter.value);
    const queryOk =
      !q ||
      r.label.toLowerCase().includes(q) ||
      r.pattern.toLowerCase().includes(q);
    return slotOk && queryOk;
  });
});

function applyPreset(id: TriagePresetId) {
  Object.assign(widget.value.gate, TRIAGE_PRESETS[id].gate);
}

function addRule() {
  const label = newRuleLabel.value.trim();
  const pattern = newRulePattern.value.trim();
  if (!label || !pattern) return;
  widget.value.wantedMods.unshift({
    id: `custom-${Date.now()}`,
    label,
    pattern,
    slots: [newRuleSlot.value],
    chase: false,
    enabled: true,
  });
  newRuleLabel.value = "";
  newRulePattern.value = "";
}

function removeRule(id: string) {
  widget.value.wantedMods = widget.value.wantedMods.filter((r) => r.id !== id);
}

function resetDefaults() {
  widget.value.wantedMods = createDefaultWantedMods();
}

const testParsed = computed(() => {
  const text = testItemText.value.trim();
  if (!text) return null;
  return parseClipboard(text);
});

const testParseError = computed(() =>
  testParsed.value?.isErr() ? testParsed.value.error : null,
);

const testResult = computed<
  | ({ kind: "gear" } & TriageResult)
  | MapTriageResult
  | PriceTriageResult
  | null
>(() => {
  if (!testParsed.value || testParsed.value.isErr()) return null;
  if (widget.value.checkWaystones && mapConfig.value) {
    const mapHit = evaluateWaystoneMap(testParsed.value.value, mapConfig.value);
    if (mapHit) return mapHit;
  }
  if (widget.value.showNinjaPrices) {
    poeNinja.queuePricesFetch();
    const priceHit = evaluateNinjaPrice(testParsed.value.value, poeNinja);
    if (priceHit) return priceHit;
  }
  const gearHit = evaluateItemTriage(testParsed.value.value, widget.value);
  return gearHit ? { kind: "gear", ...gearHit } : null;
});

function mapTestIcon(verdict: MapTriageVerdict): string {
  if (verdict === "MAP_DANGER") return "fas fa-skull-crossbones";
  if (verdict === "MAP_WARN") return "fas fa-exclamation-triangle";
  if (verdict === "MAP_SAFE") return "fas fa-check";
  return "fas fa-question";
}

const testResultClasses = computed(() => {
  if (testParseError.value) return "border-red-500 bg-red-900 text-red-200";
  if (testResult.value?.kind === "price") {
    if (testResult.value.tier === "high") {
      return "border-yellow-400 bg-yellow-900 text-yellow-200";
    }
    if (testResult.value.tier === "medium") {
      return "border-green-400 bg-green-900 text-green-200";
    }
    return "border-blue-500 bg-gray-800 text-gray-200";
  }
  switch (testResult.value?.verdict) {
    case "MAP_DANGER":
      return "border-red-500 bg-red-900 text-red-200";
    case "MAP_WARN":
      return "border-orange-500 bg-orange-900 text-orange-200";
    case "MAP_SAFE":
      return "border-green-400 bg-green-900 text-green-200";
    case "CHECK":
      return "border-green-400 bg-green-900 text-green-200";
    case "CRAFT":
      return "border-yellow-400 bg-yellow-900 text-yellow-200";
    case "SELL":
      return "border-red-500 bg-red-900 text-red-200";
    default:
      return "border-gray-600 bg-gray-800 text-gray-300";
  }
});
</script>
