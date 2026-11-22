<script setup lang="ts">
import { checkExercise, describeCorrectAnswer } from '#shared/utils/answer';
import { answerCurrent, createSession, currentExercise, getResult, isFinished } from '#shared/utils/lessonSession';
import type { ExerciseAnswer, LessonResult } from '#shared/types';
import type { LessonPracticeProps } from './types';

const props = defineProps<LessonPracticeProps>();
const emit = defineEmits<{ finished: [result: LessonResult] }>();

const session = ref(createSession(props.exercises));
const answer = ref<ExerciseAnswer>();
const feedback = ref<{ correct: boolean }>();
// Меняется после каждого ответа: заново монтирует компонент упражнения (в том числе при повторе того же).
const step = ref(0);

const current = computed(() => currentExercise(session.value));
const solved = computed(() => session.value.total - session.value.queue.length);

const check = () => {
  if (current.value && answer.value && !feedback.value) {
    feedback.value = { correct: checkExercise(current.value.exercise, answer.value) };
  }
};

const next = () => {
  if (!feedback.value) {
    return;
  }

  session.value = answerCurrent(session.value, feedback.value.correct);
  answer.value = undefined;
  feedback.value = undefined;
  step.value += 1;

  if (isFinished(session.value)) {
    emit('finished', getResult(session.value));
  }
};

const submit = () => {
  if (feedback.value) {
    next();
  } else {
    check();
  }
};
</script>

<template>
  <form
    class="lesson-practice"
    novalidate
    @submit.prevent="submit"
  >
    <div class="lesson-practice__progress">
      <progress
        aria-label="Прогресс урока"
        class="lesson-practice__bar"
        :max="session.total"
        :value="solved"
      />
      <span class="lesson-practice__count">{{ solved }} / {{ session.total }}</span>
    </div>

    <template v-if="current">
      <ExerciseChoice
        v-if="current.exercise.type === 'choice'"
        :key="step"
        v-model:answer="answer"
        :exercise="current.exercise"
        :revealed="feedback !== undefined"
      />
      <ExerciseCloze
        v-else-if="current.exercise.type === 'cloze'"
        :key="step"
        v-model:answer="answer"
        :exercise="current.exercise"
        :revealed="feedback !== undefined"
      />
      <ExerciseReorder
        v-else-if="current.exercise.type === 'reorder'"
        :key="step"
        v-model:answer="answer"
        :exercise="current.exercise"
        :revealed="feedback !== undefined"
      />
      <ExerciseTranslate
        v-else
        :key="step"
        v-model:answer="answer"
        :exercise="current.exercise"
        :revealed="feedback !== undefined"
      />

      <LessonFeedback
        v-if="feedback"
        :answer="describeCorrectAnswer(current.exercise)"
        :correct="feedback.correct"
      />
    </template>

    <UiButton
      :disabled="!feedback && !answer"
      size="lg"
      type="submit"
    >
      {{ feedback ? 'Далее' : 'Проверить' }}
    </UiButton>
  </form>
</template>

<style lang="scss" scoped>
.lesson-practice {
  @apply flex flex-col gap-6;

  &__progress {
    @apply flex items-center gap-3;
  }

  &__bar {
    @apply h-2 flex-1 appearance-none overflow-hidden rounded-full bg-secondary;
  }

  &__count {
    @apply text-sm text-muted-foreground;
  }
}

.lesson-practice__bar::-webkit-progress-bar {
  @apply bg-secondary;
}

.lesson-practice__bar::-webkit-progress-value {
  @apply rounded-full bg-primary transition-all;
}

.lesson-practice__bar::-moz-progress-bar {
  @apply rounded-full bg-primary;
}
</style>
