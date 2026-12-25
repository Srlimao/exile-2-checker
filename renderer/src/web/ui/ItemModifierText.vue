<template>
  <span>
    <span
      v-for="(part, idx) of parts"
      :key="idx"
      :class="{
        'font-exo2 font-semibold text-white': part.placeholder,
        'text-gray-200': !part.placeholder,
      }"
      >{{ part.text }}</span
    >
  </span>
</template>

<script setup lang="ts">
import { computed } from "vue";

const props = defineProps<{
  text: string;
  roll?: number;
}>();

const parts = computed(() => {
  const res = [] as Array<{ text: string; placeholder?: boolean }>;
  const regex = /(?<![#])([+-])?#/gm;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(props.text)) !== null) {
    if (match.index > lastIndex) {
      res.push({ text: props.text.slice(lastIndex, match.index) });
    }
    const sign = match[1] ?? "";
    if (props.roll == null) {
      console.log("No roll provided");
      res.push({ text: `${sign}#` });
    } else if (sign === "-") {
      res.push({
        text: props.roll < 0 ? String(props.roll) : `-${props.roll}`,
        placeholder: true,
      });
    } else if (sign === "+") {
      res.push({
        text: props.roll < 0 ? String(props.roll) : `+${props.roll}`,
        placeholder: true,
      });
    } else {
      res.push({
        text: String(props.roll),
        placeholder: true,
      });
    }
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < props.text.length) {
    res.push({ text: props.text.slice(lastIndex) });
  }
  return res;
});
</script>
