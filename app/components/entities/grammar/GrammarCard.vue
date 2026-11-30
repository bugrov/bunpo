<script setup lang="ts">
import { Circle, CircleCheck, Clock, RotateCcw } from '@lucide/vue';
import { NuxtLink } from '#components';
import { ROUTE } from '#shared/routes';
import { getStudyStatus } from '#shared/utils/studyStatus';
import type { GrammarCardProps } from './types';

const props = defineProps<GrammarCardProps>();

const statuses = {
  learned: { text: 'Изучено', icon: CircleCheck, variant: 'success' },
  started: { text: 'В процессе', icon: Clock, variant: 'neutral' },
  fresh: { text: 'Не изучено', icon: Circle, variant: 'neutral' },
} as const;

const status = computed(() => props.progress === undefined ? undefined : statuses[getStudyStatus(props.progress)]);
</script>

<template>
  <div
    class="grammar-card"
    :class="{ 'grammar-card--linked': !informational }"
  >
    <component
      :is="informational ? 'div' : NuxtLink"
      class="grammar-card__content"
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
    <div
      v-if="$slots.action"
      class="grammar-card__action"
    >
      <slot name="action" />
    </div>
  </div>
</template>

<style lang="scss" scoped>
.grammar-card {
  @apply flex items-start rounded-xl border bg-card;

  &--linked {
    @apply transition hover:border-foreground/40;
  }

  &__content {
    @apply flex min-w-0 flex-1 flex-col gap-2 rounded-xl px-4 py-3
      focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring;
  }

  &__action {
    @apply shrink-0 pt-1 pr-1;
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
