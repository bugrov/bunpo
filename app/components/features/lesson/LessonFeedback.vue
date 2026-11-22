<script setup lang="ts">
import type { LessonFeedbackProps } from './types';

defineProps<LessonFeedbackProps>();
</script>

<template>
  <p
    class="lesson-feedback"
    :class="correct ? 'lesson-feedback--correct' : 'lesson-feedback--wrong'"
    role="status"
  >
    <strong>{{ correct ? 'Верно!' : 'Неверно' }}</strong>
    <span v-if="!correct">
      Правильный ответ:
      <span lang="ja">{{ answer }}</span>
    </span>
  </p>
</template>

<style lang="scss" scoped>
.lesson-feedback {
  @apply flex flex-col gap-1 rounded-xl border px-4 py-3 text-lg;

  &--correct {
    @apply border-success bg-success/15 text-success;
  }

  &--wrong {
    @apply border-destructive bg-destructive/15 text-foreground;
  }
}
</style>
