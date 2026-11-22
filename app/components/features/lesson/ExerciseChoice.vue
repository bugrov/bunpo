<script setup lang="ts">
import { shuffle } from '#shared/utils/random';
import type { ExerciseAnswer } from '#shared/types';
import type { ExerciseChoiceProps } from './types';

const props = defineProps<ExerciseChoiceProps>();
const answer = defineModel<ExerciseAnswer | undefined>('answer');

const options = shuffle(props.exercise.options.map((text, index) => ({ text, index })));
const selected = computed(() => (answer.value?.type === 'choice' ? answer.value.index : undefined));

const select = (index: number) => {
  if (!props.revealed) {
    answer.value = { type: 'choice', index };
  }
};
</script>

<template>
  <fieldset
    class="exercise-choice"
    data-exercise-type="choice"
  >
    <legend class="exercise-choice__prompt">
      <UiRuby :text="exercise.prompt" />
    </legend>
    <div class="exercise-choice__options">
      <button
        v-for="{ text, index } in options"
        :key="index"
        :aria-pressed="selected === index"
        class="exercise-choice__option"
        :class="{
          'exercise-choice__option--selected': selected === index && !revealed,
          'exercise-choice__option--correct': revealed && index === exercise.answerIndex,
          'exercise-choice__option--wrong': revealed && selected === index && index !== exercise.answerIndex,
        }"
        :disabled="revealed"
        type="button"
        @click="select(index)"
      >
        <UiRuby :text="text" />
      </button>
    </div>
  </fieldset>
</template>

<style lang="scss" scoped>
.exercise-choice {
  @apply flex flex-col gap-4;

  &__prompt {
    @apply mb-1 text-xl font-semibold;
  }

  &__options {
    @apply grid grid-cols-1 gap-3 md:grid-cols-2;
  }

  &__option {
    @apply min-h-12 rounded-xl border bg-card px-4 py-3 text-left text-lg transition
      hover:border-foreground/40 disabled:opacity-100;

    &--selected {
      @apply border-primary;
    }

    &--correct {
      @apply border-success bg-success/15;
    }

    &--wrong {
      @apply border-destructive bg-destructive/15;
    }
  }
}
</style>
