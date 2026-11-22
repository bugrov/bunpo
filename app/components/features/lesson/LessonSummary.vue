<script setup lang="ts">
import { ROUTE } from '#shared/routes';
import { PASS_THRESHOLD } from '#shared/utils/lessonSession';
import type { LessonSummaryProps } from './types';

const props = defineProps<LessonSummaryProps>();
const emit = defineEmits<{ retry: [] }>();

const percent = computed(() => Math.round(props.result.accuracy * 100));
</script>

<template>
  <section class="lesson-summary">
    <h2 class="lesson-summary__title">
      {{ result.passed ? 'Тема пройдена' : 'Нужно ещё раз' }}
    </h2>
    <p class="lesson-summary__score">
      Верно с первой попытки: {{ result.firstTryCorrect }} из {{ result.total }} ({{ percent }}%)
    </p>
    <p
      v-if="!result.passed"
      class="lesson-summary__hint"
    >
      Чтобы тема считалась пройденной, нужно не меньше {{ PASS_THRESHOLD * 100 }}%.
    </p>
    <div class="lesson-summary__actions">
      <UiButton @click="emit('retry')">
        Пройти заново
      </UiButton>
      <NuxtLink
        class="lesson-summary__link"
        :to="{ name: ROUTE.today }"
      >
        К списку тем
      </NuxtLink>
    </div>
  </section>
</template>

<style lang="scss" scoped>
.lesson-summary {
  @apply flex flex-col gap-4;

  &__title {
    @apply text-3xl font-extrabold tracking-tight;
  }

  &__score {
    @apply text-lg;
  }

  &__hint {
    @apply text-sm text-muted-foreground;
  }

  &__actions {
    @apply flex flex-wrap items-center gap-4;
  }

  &__link {
    @apply text-primary underline-offset-4 hover:underline;
  }
}
</style>
