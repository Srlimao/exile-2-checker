<template>
  <div>
    <!-- Extra Waystone Filters Drawer -->
    <div
      v-if="showFilters"
      class="mb-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 rounded bg-gray-800 px-2 py-1"
    >
      <label class="flex items-center gap-1 text-gray-300">
        <span>{{ t(":regex_tier") }}</span>
        <input
          :value="regexOpts.minTier ?? ''"
          @input="setNumOpt('minTier', $event, 1, 16)"
          type="number"
          min="1"
          max="16"
          placeholder="1"
          class="w-10 rounded bg-gray-900 px-1 py-0.5 text-center text-gray-100"
        />
        <span class="text-gray-500">–</span>
        <input
          :value="regexOpts.maxTier ?? ''"
          @input="setNumOpt('maxTier', $event, 1, 16)"
          type="number"
          min="1"
          max="16"
          placeholder="16"
          class="w-10 rounded bg-gray-900 px-1 py-0.5 text-center text-gray-100"
        />
      </label>

      <label class="flex items-center gap-1 text-gray-300">
        <span>{{ t(":regex_revives") }} ≥</span>
        <input
          :value="regexOpts.minRevives ?? ''"
          @input="setNumOpt('minRevives', $event, 0, 6)"
          type="number"
          min="0"
          max="6"
          placeholder="0"
          class="w-10 rounded bg-gray-900 px-1 py-0.5 text-center text-gray-100"
        />
      </label>

      <label class="flex items-center gap-1 text-gray-300">
        <span>{{ t(":regex_corrupted") }}</span>
        <select
          v-model="regexOpts.corrupted"
          class="rounded bg-gray-900 px-1 py-0.5 text-gray-100"
        >
          <option value="any">{{ t(":regex_corrupted_any") }}</option>
          <option value="uncorrupted">{{ t(":regex_corrupted_no") }}</option>
          <option value="corrupted">{{ t(":regex_corrupted_yes") }}</option>
        </select>
      </label>

      <button
        @click="resetFilters"
        class="ml-auto rounded bg-gray-700 px-1.5 py-0.5 text-gray-200 hover:bg-gray-600"
      >
        Reset
      </button>
    </div>

    <!-- Token Breakdown Drawer -->
    <div
      v-if="showDetails && totalTokens > 0"
      class="mt-1.5 max-h-28 space-y-0.5 overflow-y-auto rounded bg-gray-800 p-1.5 font-mono text-[11px]"
    >
      <div
        v-for="(item, i) in result.badTokens"
        :key="'b-' + i"
        class="flex gap-2"
      >
        <span
          class="shrink-0"
          :class="regexOpts.invertMatch ? 'text-orange-300' : 'text-red-400'"
          >{{ regexOpts.invertMatch ? "" : "!" }}{{ item.token }}</span
        >
        <span class="truncate text-gray-400">{{
          item.covers.join(" · ")
        }}</span>
      </div>
      <div
        v-for="(item, i) in result.goodTokens"
        :key="'g-' + i"
        class="flex gap-2"
      >
        <span class="shrink-0 text-green-400">{{ item.token }}</span>
        <span class="truncate text-gray-400">{{
          item.covers.join(" · ")
        }}</span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18nNs } from "@/web/i18n";
import type { WaystoneRegexOptions } from "./common.js";
import type { WaystoneRegexResult } from "./waystone-regex.js";

const props = defineProps<{
  showFilters: boolean;
  showDetails: boolean;
  regexOpts: WaystoneRegexOptions;
  result: WaystoneRegexResult;
}>();

const { t } = useI18nNs("map_check");

const totalTokens = computed(
  () => props.result.badTokens.length + props.result.goodTokens.length,
);

function setNumOpt(
  key: "minTier" | "maxTier" | "minRevives",
  ev: Event,
  min: number,
  max: number,
) {
  const raw = (ev.target as HTMLInputElement).value.trim();
  if (!raw) {
    props.regexOpts[key] = null;
    return;
  }
  const num = Number.parseInt(raw, 10);
  if (Number.isNaN(num)) {
    props.regexOpts[key] = null;
    return;
  }
  props.regexOpts[key] = Math.max(min, Math.min(max, num));
}

function resetFilters() {
  props.regexOpts.minTier = null;
  props.regexOpts.maxTier = null;
  props.regexOpts.minRevives = null;
  props.regexOpts.corrupted = "any";
}
</script>
