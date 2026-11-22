<script setup lang="ts">
import type { ExerciseAnswer } from '#shared/types';
import type { ExerciseTranslateProps } from './types';

defineProps<ExerciseTranslateProps>();
const answer = defineModel<ExerciseAnswer | undefined>('answer');

const text = ref('');

watch(text, (value) => {
  answer.value = value.trim() === '' ? undefined : { type: 'translate', text: toKanaFinal(value) };
});
</script>

<template>
  <fieldset
    class="exercise-translate"
    data-exercise-type="translate"
  >
    <legend class="exercise-translate__prompt">
      Переведите на японский
    </legend>
    <p class="exercise-translate__source">
      {{ exercise.prompt }}
    </p>
    <UiKanaInput
      v-model="text"
      aria-label="Ответ на японском"
      :readonly="revealed"
    />
    <p class="exercise-translate__hint">
      Можно писать кану или ромадзи: ромадзи превратится в кану.
    </p>
  </fieldset>
</template>

<style lang="scss" scoped>
.exercise-translate {
  @apply flex flex-col gap-4;

  &__prompt {
    @apply mb-1 text-xl font-semibold;
  }

  &__source {
    @apply text-2xl;
  }

  &__hint {
    @apply text-sm text-muted-foreground;
  }
}
</style>
