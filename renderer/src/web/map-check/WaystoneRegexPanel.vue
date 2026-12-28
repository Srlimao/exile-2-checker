<template>
  <div class="border-b border-t border-gray-700 bg-gray-900 px-2 py-1.5 text-xs">
    <!-- Header & Controls -->
    <div class="mb-1.5 flex flex-wrap items-center gap-1">
      <span class="font-semibold text-gray-200">{{ t(":regex_title") }}</span>
      <span
        class="rounded px-1.5 py-0.5 font-mono text-[11px]"
        :class="
          result.isOverLimit
            ? 'bg-red-800 text-red-100'
            : 'bg-gray-800 text-gray-300'
        "
      >
        {{ result.length }} / {{ result.maxLength }}
      </span>
      <span
        v-if="result.autoCompacted"
        class="rounded bg-blue-900 px-1 py-0.5 text-[10px] text-blue-200"
      >
        {{ t(":regex_compact") }}
      </span>

      <div class="ml-auto flex flex-wrap items-center gap-1">
        <button
          @click="regexOpts.excludeDanger = !regexOpts.excludeDanger"
          class="flex items-center gap-1 rounded px-1.5 py-0.5 leading-none"
          :class="regexOpts.excludeDanger ? 'bg-red-700 text-white' : 'bg-gray-800 text-gray-400 hover:text-gray-200'"
        >
          <i class="fas fa-skull-crossbones text-[10px]"></i>
          <span>{{ result.counts.danger }}</span>
        </button>

        <button
          @click="regexOpts.excludeWarning = !regexOpts.excludeWarning"
          class="flex items-center gap-1 rounded px-1.5 py-0.5 leading-none"
          :class="regexOpts.excludeWarning ? 'bg-orange-600 text-white' : 'bg-gray-800 text-gray-400 hover:text-gray-200'"
        >
          <i class="fas fa-exclamation-triangle text-[10px]"></i>
          <span>{{ result.counts.warning }}</span>
        </button>

        <button
          @click="cycleGoodMode"
          :disabled="regexOpts.invertMatch"
          class="flex items-center gap-1 rounded px-1.5 py-0.5 leading-none disabled:opacity-40"
          :class="!regexOpts.invertMatch && regexOpts.goodMode !== 'off' ? 'bg-green-700 text-white' : 'bg-gray-800 text-gray-400 hover:text-gray-200'"
        >
          <i class="fas fa-check text-[10px]"></i>
          <span>{{ goodModeLabel }} {{ result.counts.good }}</span>
        </button>

        <button
          @click="regexOpts.invertMatch = !regexOpts.invertMatch"
          class="rounded px-1.5 py-0.5 leading-none"
          :class="regexOpts.invertMatch ? 'bg-red-900 text-red-200' : 'bg-gray-800 text-gray-300 hover:text-white'"
        >
          {{ regexOpts.invertMatch ? t(":regex_bricked") : t(":regex_runnable") }}
        </button>

        <button
          @click="regexOpts.compact = !regexOpts.compact"
          class="rounded px-1.5 py-0.5 leading-none"
          :class="regexOpts.compact ? 'bg-blue-700 text-white' : 'bg-gray-800 text-gray-400 hover:text-gray-200'"
        >
          {{ t(":regex_compact") }}
        </button>

        <button
          @click="showFilters = !showFilters"
          class="rounded px-1.5 py-0.5 leading-none"
          :class="showFilters || activeFilterCount > 0 ? 'bg-gray-700 text-white' : 'bg-gray-800 text-gray-400 hover:text-gray-200'"
        >
          {{ t(":regex_filters") }}<span v-if="activeFilterCount > 0" class="ml-1 text-blue-300">{{ activeFilterCount }}</span>
        </button>

        <button
          v-if="totalTokens > 0"
          @click="showDetails = !showDetails"
          class="rounded px-1.5 py-0.5 leading-none"
          :class="showDetails ? 'bg-gray-700 text-white' : 'bg-gray-800 text-gray-400 hover:text-gray-200'"
        >
          {{ t(":regex_tokens") }}
        </button>
      </div>
    </div>

    <WaystoneRegexDrawers
      :show-filters="showFilters"
      :show-details="false"
      :regex-opts="regexOpts"
      :result="result"
    />

    <!-- Output & Actions -->
    <div class="flex items-center gap-1">
      <input
        readonly
        :value="result.regex"
        :placeholder="t(':regex_placeholder')"
        @click="selectAll"
        class="min-w-0 flex-1 rounded border bg-gray-800 px-2 py-1 font-mono text-xs text-gray-100"
        :class="result.isOverLimit ? 'border-red-600' : 'border-gray-700'"
      />
      <button
        @click="copyRegex"
        :disabled="!result.regex"
        class="rounded bg-gray-700 px-2 py-1 text-gray-100 hover:bg-gray-600 disabled:opacity-40"
      >
        <i
          class="mr-1"
          :class="copied ? 'fas fa-check text-green-400' : 'fas fa-copy'"
        ></i>
        {{ copied ? t(":regex_copied") : t(":regex_copy") }}
      </button>
      <button
        @click="sendToStash"
        :disabled="!result.regex || result.isOverLimit"
        class="rounded bg-blue-700 px-2 py-1 text-white hover:bg-blue-600 disabled:opacity-40"
      >
        <i class="fas fa-search mr-1"></i>{{ t(":regex_stash") }}
      </button>
      <button
        v-if="targetStashWidget"
        @click="saveToStashWidget"
        :disabled="!result.regex"
        class="rounded bg-gray-700 px-2 py-1 text-gray-100 hover:bg-gray-600 disabled:opacity-40"
      >
        <i
          class="mr-1"
          :class="saved ? 'fas fa-check text-green-400' : 'fas fa-plus'"
        ></i>
        {{ saved ? t(":regex_saved") : t(":regex_save_stash") }}
      </button>
    </div>

    <!-- Warnings -->
    <div v-if="result.isOverLimit" class="mt-1 text-red-400">
      <i class="fas fa-exclamation-circle mr-1"></i>{{ t(":regex_over_limit") }}
    </div>
    <div v-if="result.counts.skippedOutdated > 0" class="mt-1 text-orange-400">
      <i class="fas fa-exclamation-triangle mr-1"></i
      >{{ t(":regex_outdated_skipped", [result.counts.skippedOutdated]) }}
    </div>

    <WaystoneRegexDrawers
      :show-filters="false"
      :show-details="showDetails"
      :regex-opts="regexOpts"
      :result="result"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18nNs } from "@/web/i18n";
import { MainProcess } from "@/web/background/IPC";
import type { Config } from "@/web/Config";
import type { StashSearchWidget } from "@/web/stash-search/widget";
import {
  defaultWaystoneRegexOptions,
  type MapCheckConfig,
  type WaystoneRegexOptions,
} from "./common.js";
import { generateWaystoneRegexFromApp } from "./waystone-regex.js";
import WaystoneRegexDrawers from "./WaystoneRegexDrawers.vue";

const props = defineProps<{
  config: Config;
  maps: MapCheckConfig;
}>();

const { t } = useI18nNs("map_check");
const ROMAN = ["I", "II", "III"];

watch(
  () => props.maps,
  (maps) => {
    if (!maps.regex) {
      maps.regex = defaultWaystoneRegexOptions();
    }
  },
  { immediate: true },
);

const regexOpts = computed<WaystoneRegexOptions>(
  () => props.maps.regex ?? defaultWaystoneRegexOptions(),
);

const result = computed(() => generateWaystoneRegexFromApp(props.maps));
const totalTokens = computed(
  () => result.value.badTokens.length + result.value.goodTokens.length,
);

const showFilters = ref(false);
const showDetails = ref(false);
const copied = ref(false);
const saved = ref(false);

const activeFilterCount = computed(() => {
  let count = 0;
  if (regexOpts.value.minTier != null || regexOpts.value.maxTier != null)
    count++;
  if (regexOpts.value.minRevives != null && regexOpts.value.minRevives > 0)
    count++;
  if (regexOpts.value.corrupted !== "any") count++;
  return count;
});

const goodModeLabel = computed(() => {
  switch (regexOpts.value.goodMode) {
    case "any":
      return t(":regex_good_any");
    case "all":
      return t(":regex_good_all");
    default:
      return t(":regex_good_off");
  }
});

const targetStashWidget = computed<StashSearchWidget | undefined>(() => {
  const stashWidgets = props.config.widgets.filter(
    (w): w is StashSearchWidget => w.wmType === "stash-search",
  );
  if (stashWidgets.length === 0) return undefined;
  return (
    stashWidgets.find((w) => /map|waystone/i.test(w.wmTitle)) ?? stashWidgets[0]
  );
});

function cycleGoodMode() {
  const order: WaystoneRegexOptions["goodMode"][] = ["off", "any", "all"];
  const idx = order.indexOf(regexOpts.value.goodMode);
  regexOpts.value.goodMode = order[(idx + 1) % order.length];
}

function selectAll(ev: MouseEvent) {
  (ev.target as HTMLInputElement).select();
}

async function copyRegex() {
  const text = result.value.regex;
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const el = document.createElement("textarea");
    el.value = text;
    document.body.appendChild(el);
    el.select();
    document.execCommand("copy");
    document.body.removeChild(el);
  }
  copied.value = true;
  setTimeout(() => {
    copied.value = false;
  }, 1500);
}

function sendToStash() {
  if (!result.value.regex || result.value.isOverLimit) return;
  MainProcess.sendEvent({
    name: "CLIENT->MAIN::user-action",
    payload: { action: "stash-search", text: result.value.regex },
  });
}

function saveToStashWidget() {
  const widget = targetStashWidget.value;
  if (!widget || !result.value.regex) return;
  const entryName = `Waystone Regex (${ROMAN[props.maps.profile - 1] ?? props.maps.profile})`;
  const existing = widget.entries.find((e) => e.name === entryName);
  if (existing) {
    existing.text = result.value.regex;
  } else {
    widget.entries.push({
      id: Math.max(0, ...widget.entries.map((e) => e.id)) + 1,
      name: entryName,
      text: result.value.regex,
      hotkey: null,
    });
  }
  saved.value = true;
  setTimeout(() => {
    saved.value = false;
  }, 1500);
}
</script>
