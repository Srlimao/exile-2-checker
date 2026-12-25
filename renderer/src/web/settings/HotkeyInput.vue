<template>
  <input
    @keyup="handleKeyup"
    @keydown.prevent
    :placeholder="modelValue || t('settings.no_key')"
    :class="{ 'placeholder-red-400': !modelValue }"
    class="font-poe rounded bg-gray-900 px-1 text-center"
  />
</template>

<script lang="ts">
import { defineComponent, PropType } from "vue";
import { useI18n } from "vue-i18n";
import { KeyToCode, hotkeyToString } from "@ipc/KeyToCode";

export default defineComponent({
  emits: ["update:modelValue"],
  props: {
    modelValue: {
      type: String as PropType<string | null>,
      default: null,
    },
    noModKeys: {
      type: Boolean,
      default: false,
    },
    singleKey: {
      type: Boolean,
      default: false,
    },
    required: {
      type: Boolean,
      default: false,
    },
  },
  setup(props, ctx) {
    const { t } = useI18n();

    return {
      t,
      handleKeyup(e: KeyboardEvent) {
        e.preventDefault();
        e.stopPropagation();

        if (e.code === "Backspace") {
          if (!props.required) {
            ctx.emit("update:modelValue", null);
          }
          return;
        }

        if (props.singleKey) {
          if (e.code === "AltLeft" || e.code === "AltRight") {
            ctx.emit("update:modelValue", "Alt");
            return;
          }
          if (e.code === "ControlLeft" || e.code === "ControlRight") {
            ctx.emit("update:modelValue", "Ctrl");
            return;
          }
          if (e.code === "ShiftLeft" || e.code === "ShiftRight") {
            ctx.emit("update:modelValue", "Shift");
            return;
          }
          let single = e.code;
          if (single.startsWith("Key")) {
            single = single.slice("Key".length);
          } else if (single.startsWith("Digit")) {
            single = single.slice("Digit".length);
          } else if (e.key === "Cancel" && single === "Pause") {
            single = "Cancel";
          }
          if (
            (KeyToCode as Record<string, number>)[single] &&
            single !== "F12"
          ) {
            ctx.emit("update:modelValue", single);
          }
          return;
        }

        let { code, ctrlKey, shiftKey, altKey } = e;

        if (code.startsWith("Key")) {
          code = code.slice("Key".length);
        } else if (code.startsWith("Digit")) {
          code = code.slice("Digit".length);
        } else if (e.key === "Cancel" && code === "Pause") {
          code = "Cancel";
        }

        if ((KeyToCode as Record<string, number>)[code]) {
          code = hotkeyToString([code], ctrlKey, shiftKey, altKey);
          if (code.includes("F12")) return;
          if (props.noModKeys && code.includes("+")) return;
          ctx.emit("update:modelValue", code);
        }
      },
    };
  },
});
</script>
