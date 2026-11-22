<script setup lang="ts">
import { ROUTE } from '#shared/routes';
import type { GrammarCardProps } from './types';

defineProps<GrammarCardProps>();
</script>

<template>
  <NuxtLink
    class="grammar-card"
    :to="{ name: ROUTE.lesson, params: { id: topic.id } }"
  >
    <span class="grammar-card__head">
      <UiBadge variant="accent">
        {{ topic.level.toUpperCase() }}
      </UiBadge>
      <span class="grammar-card__title">
        <UiRuby :text="topic.title" />
      </span>
    </span>
    <span class="grammar-card__summary">{{ topic.summary }}</span>
  </NuxtLink>
</template>

<style lang="scss" scoped>
.grammar-card {
  @apply flex flex-col gap-2 rounded-xl border bg-card px-4 py-3 transition hover:border-foreground/40;

  &__head {
    @apply flex items-center gap-3;
  }

  &__title {
    @apply text-lg font-semibold;
  }

  &__summary {
    @apply text-sm text-muted-foreground;
  }
}
</style>
