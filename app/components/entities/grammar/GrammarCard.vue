<script setup lang="ts">
import { Circle, CircleCheck, Clock, RotateCcw } from '@lucide/vue';
import { NuxtLink } from '#components';
import { ROUTE } from '#shared/routes';
import type { GrammarCardProps } from './types';

const props = defineProps<GrammarCardProps>();

const statuses = {
  learned: { text: 'Изучено', icon: CircleCheck, variant: 'success' },
  started: { text: 'В процессе', icon: Clock, variant: 'neutral' },
  fresh: { text: 'Не изучено', icon: Circle, variant: 'neutral' },
} as const;

const status = computed(() => {
  if (props.progress === undefined) {
    return;
  }
  if (props.progress?.passedAt) {
    return statuses.learned;
  }

  return props.progress?.theoryCompletedAt ? statuses.started : statuses.fresh;
});
</script>

<template>
  <component
    :is="informational ? 'div' : NuxtLink"
    class="grammar-card"
    :class="{ 'grammar-card--linked': !informational }"
    :to="informational ? undefined : { name: ROUTE.lesson, params: { id: topic.id } }"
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
    <span
      v-if="status"
      class="grammar-card__progress"
    >
      <UiBadge
        class="grammar-card__badge"
        :variant="status.variant"
      >
        <component
          :is="status.icon"
          :size="14"
          aria-hidden="true"
        />
        {{ status.text }}
      </UiBadge>
      <UiBadge
        v-if="progress?.due"
        class="grammar-card__badge"
        variant="accent"
      >
        <RotateCcw
          :size="14"
          aria-hidden="true"
        />
        Повторить
      </UiBadge>
    </span>
  </component>
</template>

<style lang="scss" scoped>
.grammar-card {
  @apply flex flex-col gap-2 rounded-xl border bg-card px-4 py-3;

  &--linked {
    @apply transition hover:border-foreground/40
      focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring;
  }

  &__head {
    @apply flex items-center gap-3;
  }

  &__title {
    @apply text-lg font-semibold;
  }

  &__summary {
    @apply text-sm text-muted-foreground;
  }

  &__progress {
    @apply flex flex-wrap gap-2;
  }

  &__badge {
    @apply gap-1.5;
  }
}
</style>
