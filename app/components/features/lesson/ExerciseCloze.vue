<script setup lang="ts">
import { parseCloze } from '#shared/utils/cloze';
import type { ExerciseAnswer } from '#shared/types';
import type { ExerciseClozeProps } from './types';

const props = defineProps<ExerciseClozeProps>();
const answer = defineModel<ExerciseAnswer | undefined>('answer');

// Номер пропуска считаем заранее: v-model каждого поля привязан к своему элементу массива.
const parts = computed(() => {
  let blankIndex = -1;

  return parseCloze(props.exercise.text).map((segment) => {
    if (segment.kind === 'blank') {
      blankIndex += 1;
    }

    return { segment, blankIndex };
  });
});

const inputs = ref<string[]>(parts.value.flatMap((part) => (part.segment.kind === 'blank' ? [''] : [])));

watch(
  inputs,
  (values) => {
    answer.value = values.every((value) => value.trim() !== '') ? { type: 'cloze', inputs: values.map(toKanaFinal) } : undefined;
  },
  { deep: true },
);
</script>

<template>
  <fieldset
    class="exercise-cloze"
    data-exercise-type="cloze"
  >
    <legend class="exercise-cloze__prompt">
      Заполните пропуски
    </legend>
    <p class="exercise-cloze__sentence">
      <template
        v-for="(part, index) in parts"
        :key="index"
      >
        <UiRuby
          v-if="part.segment.kind === 'text'"
          :text="part.segment.text"
        />
        <UiKanaInput
          v-else
          v-model="inputs[part.blankIndex]"
          :aria-label="`Пропуск ${part.blankIndex + 1}`"
          class="exercise-cloze__blank"
          :readonly="revealed"
        />
      </template>
    </p>
    <p class="exercise-cloze__translation">
      {{ exercise.translation }}
    </p>
  </fieldset>
</template>

<style lang="scss" scoped>
.exercise-cloze {
  @apply flex flex-col gap-4;

  &__prompt {
    @apply mb-1 text-xl font-semibold;
  }

  &__sentence {
    @apply flex flex-wrap items-center gap-x-2 gap-y-3 text-2xl;
  }

  &__blank {
    @apply max-w-40;
  }

  &__translation {
    @apply text-sm text-muted-foreground;
  }
}
</style>
