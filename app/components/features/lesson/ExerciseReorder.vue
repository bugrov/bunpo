<script setup lang="ts">
import type { ExerciseAnswer } from '#shared/types';
import type { ExerciseReorderProps } from './types';

const props = defineProps<ExerciseReorderProps>();
const answer = defineModel<ExerciseAnswer | undefined>('answer');

// Слово хранится с номером: одинаковые слова в предложении различаются.
const tokens = props.exercise.words.map((word, id) => ({ id, word }));

const pool = ref(tokens);
const placed = ref<typeof tokens>([]);

const sync = () => {
  answer.value = pool.value.length === 0 ? { type: 'reorder', words: placed.value.map((token) => token.word) } : undefined;
};

const place = (id: number) => {
  const token = pool.value.find((item) => item.id === id);

  if (token && !props.locked) {
    pool.value = pool.value.filter((item) => item.id !== id);
    placed.value = [...placed.value, token];
    sync();
  }
};

const unplace = (id: number) => {
  const token = placed.value.find((item) => item.id === id);

  if (token && !props.locked) {
    placed.value = placed.value.filter((item) => item.id !== id);
    pool.value = [...pool.value, token];
    sync();
  }
};
</script>

<template>
  <fieldset
    class="exercise-reorder"
    data-exercise-type="reorder"
  >
    <legend class="exercise-reorder__prompt">
      Соберите предложение
    </legend>
    <ExerciseText :text="exercise.translation" />
    <div
      aria-label="Ваш ответ"
      class="exercise-reorder__answer"
      role="group"
    >
      <button
        v-for="token in placed"
        :key="token.id"
        class="exercise-reorder__word exercise-reorder__word--placed"
        :disabled="locked"
        type="button"
        @click="unplace(token.id)"
      >
        {{ token.word }}
      </button>
    </div>
    <div
      aria-label="Слова"
      class="exercise-reorder__pool"
      role="group"
    >
      <button
        v-for="token in pool"
        :key="token.id"
        class="exercise-reorder__word"
        :disabled="locked"
        type="button"
        @click="place(token.id)"
      >
        {{ token.word }}
      </button>
    </div>
  </fieldset>
</template>

<style lang="scss" scoped>
.exercise-reorder {
  @apply flex flex-col gap-4;

  &__prompt {
    @apply mb-1 text-xl font-semibold;
  }

  &__answer {
    @apply flex min-h-16 flex-wrap items-center gap-2 rounded-xl border border-dashed p-3;
  }

  &__pool {
    @apply flex flex-wrap gap-2;
  }

  &__word {
    @apply min-h-11 rounded-lg border bg-card px-4 py-2 text-xl transition hover:border-foreground/40 disabled:opacity-100;

    &--placed {
      @apply border-primary;
    }
  }
}
</style>
