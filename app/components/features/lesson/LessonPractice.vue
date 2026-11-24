<script setup lang="ts">
import { exerciseAnswerSchema } from '#shared/schemas/progress';
import type { AttemptAnswerDto, AttemptSubmission, ExerciseAnswer } from '#shared/types';
import { fetchErrorStatus } from '~/utils/errors';
import type { LessonPracticeEmits, LessonPracticeProps } from './types';

const props = defineProps<LessonPracticeProps>();
const emit = defineEmits<LessonPracticeEmits>();

const turn = shallowRef(props.initialTurn);
const answer = ref<ExerciseAnswer>();
const pending = shallowRef<AttemptSubmission>();
const response = shallowRef<AttemptAnswerDto>();
const submitting = ref(false);
const needsRecovery = ref(false);
const errorMessage = ref('');
const controller = new AbortController();
const { signal } = controller;

onScopeDispose(() => {
  controller.abort();
});

const exercise = computed(() => turn.value.exercise);
const feedback = computed(() => response.value?.feedback);
const answered = computed(() => response.value?.result?.total ?? response.value?.next?.solved ?? turn.value.solved);
const locked = computed(() => pending.value !== undefined || response.value !== undefined);
const canRequestRule = computed(() => !needsRecovery.value && (!pending.value || Boolean(response.value?.next)));
defineExpose({ canRequestRule });

const submitLabel = computed(() => {
  if (submitting.value) {
    return 'Отправляем…';
  }
  if (response.value) {
    return 'Далее';
  }

  return pending.value ? 'Повторить отправку' : 'Проверить';
});

const next = () => {
  const accepted = response.value;
  if (!accepted) {
    return;
  }

  answer.value = undefined;
  pending.value = undefined;
  response.value = undefined;

  if (accepted.result) {
    emit('finished', accepted.result);
  } else if (accepted.next) {
    turn.value = accepted.next;
  }
};

const submit = async () => {
  if (props.submissionPaused || submitting.value || needsRecovery.value) {
    return;
  }
  if (response.value) {
    next();

    return;
  }
  if (!answer.value && !pending.value) {
    return;
  }

  errorMessage.value = '';
  if (!pending.value) {
    const parsed = exerciseAnswerSchema.safeParse(answer.value);
    if (!parsed.success) {
      errorMessage.value = 'Проверьте длину ответа и заполните все поля.';

      return;
    }

    pending.value = { requestId: crypto.randomUUID(), step: turn.value.step, answer: parsed.data };
  }

  submitting.value = true;
  try {
    const id = encodeURIComponent(turn.value.attemptId);
    const accepted = await $fetch<AttemptAnswerDto>(`/api/attempts/${id}/answers`, {
      method: 'POST',
      body: pending.value,
      retry: 0,
      signal,
    });
    if (!accepted.result && !accepted.next) {
      throw new Error('В ответе сервера нет результата или следующего шага');
    }
    if (!signal.aborted) {
      response.value = accepted;
    }
  } catch (error) {
    if (signal.aborted) {
      return;
    }

    switch (fetchErrorStatus(error)) {
      case 404:
      case 409:
        needsRecovery.value = true;
        errorMessage.value = 'Попытка изменилась. Восстановите её, чтобы продолжить.';
        break;
      case 400:
      case 413:
        pending.value = undefined;
        errorMessage.value = 'Проверьте ответ и отправьте его ещё раз.';
        break;
      default:
        errorMessage.value = 'Не удалось отправить ответ. Повторите отправку.';
    }
  } finally {
    submitting.value = false;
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
        aria-label="Выполнено упражнений"
        class="lesson-practice__bar"
        :max="turn.total"
        :value="answered"
      />
      <span class="lesson-practice__count">{{ answered }} / {{ turn.total }}</span>
    </div>

    <ExerciseChoice
      v-if="exercise.type === 'choice'"
      :key="turn.step"
      v-model:answer="answer"
      :correct-option-index="feedback?.correctOptionIndex"
      :exercise="exercise"
      :locked="locked"
    />
    <ExerciseCloze
      v-else-if="exercise.type === 'cloze'"
      :key="turn.step"
      v-model:answer="answer"
      :exercise="exercise"
      :locked="locked"
    />
    <ExerciseReorder
      v-else-if="exercise.type === 'reorder'"
      :key="turn.step"
      v-model:answer="answer"
      :exercise="exercise"
      :locked="locked"
    />
    <ExerciseTranslate
      v-else
      :key="turn.step"
      v-model:answer="answer"
      :exercise="exercise"
      :locked="locked"
    />

    <LessonFeedback
      v-if="feedback"
      :answer="feedback.correctAnswer"
      :correct="feedback.correct"
    />
    <p
      v-if="errorMessage"
      role="alert"
    >
      {{ errorMessage }}
    </p>

    <UiButton
      v-if="needsRecovery"
      size="lg"
      @click="emit('recover')"
    >
      Восстановить попытку
    </UiButton>
    <UiButton
      v-else
      :disabled="submissionPaused || submitting || (!response && !pending && !answer)"
      size="lg"
      type="submit"
    >
      {{ submitLabel }}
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
