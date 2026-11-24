<script setup lang="ts">
import { ROUTE } from '#shared/routes';
import { PASS_THRESHOLD } from '#shared/utils/lessonSession';
import { lessonGradeLabels } from '~/utils/lessonGradeLabels';
import type { LessonSummaryProps } from './types';

const props = defineProps<LessonSummaryProps>();
const emit = defineEmits<{ retry: [] }>();

const percent = computed(() => Math.round(props.result.accuracy * 100));
const correctToPass = computed(() => Math.ceil(props.result.total * PASS_THRESHOLD));
const heading = computed(() => {
  if (props.manual) {
    return 'Перепрохождение завершено';
  }

  return props.result.passed ? 'Тема пройдена' : 'Нужно ещё раз';
});
</script>

<template>
  <section class="lesson-summary">
    <h2 class="lesson-summary__title">
      {{ heading }}
    </h2>
    <p class="lesson-summary__score">
      Верно с первой попытки: {{ result.firstTryCorrect }} из {{ result.total }} ({{ percent }}%)
    </p>
    <p>Оценка: {{ lessonGradeLabels[result.grade] }}</p>
    <p
      v-if="!manual"
      class="lesson-summary__hint"
    >
      Чтобы пройти тему, ответьте верно на все {{ correctToPass }} заданий.
    </p>
    <div class="lesson-summary__actions">
      <UiButton
        :disabled="retryDisabled"
        @click="emit('retry')"
      >
        {{ retryPending ? 'Готовим практику…' : canRepeat ? 'Пройти ещё раз' : 'Попробовать ещё раз' }}
      </UiButton>
      <NuxtLink
        class="lesson-summary__link"
        :to="{ name: ROUTE.grammar }"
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
