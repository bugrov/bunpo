<script setup lang="ts" generic="T extends string">
import { ChevronDown } from '@lucide/vue';

defineOptions({ inheritAttrs: false });
const model = defineModel<T>({ required: true });
</script>

<template>
  <div class="ui-select">
    <select
      v-bind="$attrs"
      v-model="model"
      class="ui-select__control"
    >
      <slot />
    </select>
    <ChevronDown
      class="ui-select__arrow"
      :size="16"
      aria-hidden="true"
    />
  </div>
</template>

<style lang="scss" scoped>
.ui-select {
  @apply relative w-full min-w-0;

  &__control {
    @apply h-9 w-full min-w-0 appearance-none rounded-xl border border-input bg-card pr-11 pl-3 text-base text-foreground
      focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring
      disabled:cursor-not-allowed disabled:opacity-50 pointer-coarse:h-11 forced-colors:appearance-auto;
  }

  &__arrow {
    @apply pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 text-muted-foreground forced-colors:hidden;
  }
}
</style>
