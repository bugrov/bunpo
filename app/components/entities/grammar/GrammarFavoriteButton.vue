<script setup lang="ts">
import { Star, StarOff } from '@lucide/vue';
import type { GrammarFavoriteButtonProps } from './types';

const props = defineProps<GrammarFavoriteButtonProps>();
const label = computed(() => {
  if (props.retry) {
    return 'Повторить изменение избранного';
  }
  if (props.favorite === null) {
    return 'Избранное недоступно';
  }

  return 'Избранное';
});
</script>

<template>
  <UiButton
    class="grammar-favorite-button"
    variant="ghost"
    size="sm"
    :disabled="favorite === null && !retry"
    :aria-disabled="pending || undefined"
    :aria-label="label"
    :aria-pressed="favorite ?? undefined"
    :title="label"
  >
    <component
      :is="favorite === null ? StarOff : Star"
      :size="18"
      :class="{ 'grammar-favorite-button__icon--active': favorite === true }"
      aria-hidden="true"
    />
  </UiButton>
</template>

<style lang="scss" scoped>
.grammar-favorite-button {
  @apply pointer-coarse:min-w-11 aria-disabled:opacity-50;

  &__icon {
    &--active {
      @apply fill-primary text-primary;
    }
  }
}
</style>
