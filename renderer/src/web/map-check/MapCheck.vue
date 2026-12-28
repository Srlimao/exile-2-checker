<template>
  <div
    class="border-4 border-gray-900 bg-gray-800 text-gray-200"
    style="min-width: 20rem; max-width: min(100vw - var(--game-panel), 30rem)"
  >
    <div class="flex items-baseline gap-2 bg-gray-900 px-8 py-1">
      <div class="flex-1 text-center">{{ mapName }}</div>
      <div class="ml-8 text-gray-400">{{ t("map_check.profile") }}</div>
      <div class="flex gap-0.5">
        <button
          v-for="profile in profiles"
          :key="profile.text"
          @click="profile.select"
          :class="{ 'border border-gray-600': profile.active }"
          class="w-6 bg-gray-800"
        >
          {{ profile.text }}
        </button>
      </div>
    </div>
    <FullscreenImage v-if="image" :src="image" style="height: auto" />
    <div v-if="!mapStats.length" class="px-8 py-2">
      {{ t("map_check.no_mods") }}
    </div>
    <div v-else class="flex flex-col py-2">
      <MapStatButton
        v-for="stat in mapStats"
        :key="stat.matcher + stat.type"
        :stat="stat"
        :config="config"
      />
      <div
        v-for="stat of item.unknownModifiers"
        :key="stat.type + '/' + stat.text"
        class="px-8 py-1"
      >
        <span class="text-orange-400"
          >{{ t("Not recognized modifier") }} &mdash;</span
        >
        {{ stat.text }}
      </div>
    </div>
    <div v-if="hasOutdatedTranslation" class="bg-gray-700 px-8 py-2">
      {{ t("map_check.has_outdated") }}
    </div>
    <div
      class="flex items-center gap-2 border-t border-gray-700 bg-gray-900 px-3 py-1.5 text-xs"
    >
      <span class="shrink-0 text-gray-400">{{
        t("map_check.regex_title")
      }}</span>
      <span
        class="shrink-0 rounded px-1 py-0.5 font-mono text-[11px]"
        :class="
          regexResult.isOverLimit
            ? 'bg-red-800 text-red-100'
            : 'bg-gray-800 text-gray-300'
        "
      >
        {{ regexResult.length }}/{{ regexResult.maxLength }}
      </span>
      <span class="min-w-0 flex-1 truncate font-mono text-gray-400">{{
        regexResult.regex || t("map_check.regex_placeholder")
      }}</span>
      <button
        @click="copyRegex"
        :disabled="!regexResult.regex"
        class="shrink-0 rounded bg-gray-700 px-2 py-0.5 text-gray-100 hover:bg-gray-600 disabled:opacity-40"
      >
        <i
          class="mr-1"
          :class="copied ? 'fas fa-check text-green-400' : 'fas fa-copy'"
        ></i>
        {{ copied ? t("map_check.regex_copied") : t("map_check.regex_copy") }}
      </button>
      <button
        @click="sendToStash"
        :disabled="!regexResult.regex || regexResult.isOverLimit"
        class="shrink-0 rounded bg-blue-700 px-2 py-0.5 text-white hover:bg-blue-600 disabled:opacity-40"
      >
        <i class="fas fa-search mr-1"></i>{{ t("map_check.regex_stash") }}
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { ItemRarity, ParsedItem } from "@/parser";
import { MainProcess } from "@/web/background/IPC";
import { prepareMapStats } from "./prepare-map-stats";
import { type MapCheckConfig, isOutdated } from "./common.js";
import { generateWaystoneRegexFromApp } from "./waystone-regex.js";

import MapStatButton from "./MapStatButton.vue";
import FullscreenImage from "@/web/ui/FullscreenImage.vue";

const props = defineProps<{
  item: ParsedItem;
  config: MapCheckConfig;
}>();

const { t } = useI18n();

const hasOutdatedTranslation = computed<boolean>(() => {
  const { profile } = props.config;
  return props.config.selectedStats.some((entry) => isOutdated(profile, entry));
});

const mapName = computed(() => props.item.info.name);

const image = computed(() =>
  props.item.rarity === ItemRarity.Unique && props.item.isUnidentified
    ? undefined
    : props.item.info.map?.screenshot,
);

const mapStats = computed(() => prepareMapStats(props.item));
const regexResult = computed(() => generateWaystoneRegexFromApp(props.config));
const copied = ref(false);

async function copyRegex() {
  const text = regexResult.value.regex;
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
  if (!regexResult.value.regex || regexResult.value.isOverLimit) return;
  MainProcess.sendEvent({
    name: "CLIENT->MAIN::user-action",
    payload: { action: "stash-search", text: regexResult.value.regex },
  });
}

const profiles = computed(() => {
  const ROMAN_NUMERALS = ["I", "II", "III"];
  return ROMAN_NUMERALS.map((text, i) => ({
    text,
    active: props.config.profile === i + 1,
    select: () => {
      props.config.profile = i + 1;
    },
  }));
});
</script>
