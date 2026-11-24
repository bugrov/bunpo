<script setup lang="ts">
import type { AttemptStart, AttemptTurnDto, LessonResult, ProgressDto, TopicProgressDto } from '#shared/types';
import { fetchErrorStatus } from '~/utils/errors';
import type { LessonFlowEmits, LessonFlowProps, LessonStage } from './types';

const props = defineProps<LessonFlowProps>();
const emit = defineEmits<LessonFlowEmits>();

const stage = ref<LessonStage>('theory');
const turn = shallowRef<AttemptTurnDto>();
const result = ref<LessonResult>();
const showRule = ref(false);
const starting = ref(false);
const startError = ref('');
const manual = ref(false);
const resetGeneration = ref<number>();
const resetPending = ref(false);
const resetError = ref('');
const practiceButton = useTemplateRef('practiceButton');
const ruleId = useId();
const controller = new AbortController();
const { signal } = controller;
const topicUrl = computed(() => `/api/progress/${encodeURIComponent(props.point.id)}`);

const { data: progress, status: progressStatus, refresh, clear } = useFetch<ProgressDto>('/api/progress', {
  key: `lesson-progress:${useId()}`,
  lazy: true,
  retry: 0,
  dedupe: 'defer',
  getCachedData: () => undefined,
  signal,
});
const state = computed(() => progress.value?.topics[props.point.id]);
const mode = computed(() => state.value?.passedAt ? 'manual' : 'lesson');
const generation = computed(() => state.value?.generation ?? 0);
const confirming = computed(() => resetGeneration.value !== undefined);
const canReset = computed(() => Boolean(state.value?.theoryCompletedAt ?? state.value?.passedAt));
const canStart = computed(() => progressStatus.value === 'success' && !starting.value && !confirming.value && !resetPending.value);

onScopeDispose(() => {
  controller.abort();
});

const returnToTheory = () => {
  turn.value = undefined;
  result.value = undefined;
  showRule.value = false;
  stage.value = 'theory';
};

const start = async () => {
  if (!canStart.value || !progress.value) {
    return;
  }

  starting.value = true;
  startError.value = '';
  resetError.value = '';
  const snapshot = progress.value;
  const body = { mode: mode.value, generation: generation.value } satisfies AttemptStart;

  try {
    if (body.mode === 'lesson' && !state.value?.theoryCompletedAt) {
      const updated = await $fetch<TopicProgressDto>(`${topicUrl.value}/theory`, {
        method: 'PUT', body: { generation: body.generation }, retry: 0, signal,
      });
      signal.throwIfAborted();
      progress.value = { ...snapshot, topics: { ...snapshot.topics, [props.point.id]: updated } };
      emit('theoryCompleted');
    }

    const attempt = await $fetch<AttemptTurnDto>(`${topicUrl.value}/attempts`, { method: 'POST', body, retry: 0, signal });
    signal.throwIfAborted();
    turn.value = attempt;
    manual.value = body.mode === 'manual';
    result.value = undefined;
    showRule.value = false;
    stage.value = 'practice';
  } catch (error) {
    if (!signal.aborted) {
      if (fetchErrorStatus(error) === 409) {
        returnToTheory();
        startError.value = 'Прогресс изменился. Начните практику ещё раз.';
        await refresh();
      } else {
        startError.value = 'Не удалось начать практику. Попробуйте ещё раз.';
      }
    }
  } finally {
    starting.value = false;
  }
};

const recover = async () => {
  if (!turn.value || confirming.value) {
    return;
  }

  const previousGeneration = generation.value;
  const previousMode = mode.value;
  returnToTheory();
  await refresh();
  if (!signal.aborted && generation.value === previousGeneration && mode.value === previousMode) {
    await start();
  }
};

const finish = async (value: LessonResult) => {
  if (!turn.value) {
    return;
  }

  const previousGeneration = generation.value;
  turn.value = undefined;
  result.value = value;
  stage.value = 'result';
  await refresh();
  if (!signal.aborted && progressStatus.value === 'success' && generation.value !== previousGeneration) {
    returnToTheory();
  }
};

const requestReset = () => {
  if (canReset.value && canStart.value) {
    resetError.value = '';
    resetGeneration.value = generation.value;
  }
};

const cancelReset = () => {
  if (!resetPending.value) {
    resetGeneration.value = undefined;
    resetError.value = '';
  }
};

const confirmReset = async () => {
  const confirmedGeneration = resetGeneration.value;
  if (confirmedGeneration === undefined || resetPending.value) {
    return;
  }

  resetPending.value = true;
  resetError.value = '';
  try {
    await $fetch(topicUrl.value, { method: 'DELETE', body: { generation: confirmedGeneration }, retry: 0, signal }).catch((error: unknown) => {
      if (fetchErrorStatus(error) !== 409) {
        throw error;
      }
      resetError.value = 'Прогресс изменился. Подтвердите сброс ещё раз.';
    });
    signal.throwIfAborted();
    startError.value = '';
    returnToTheory();
    clear();
    await refresh();
    resetGeneration.value = undefined;
  } catch {
    if (!signal.aborted) {
      resetError.value = 'Не удалось сбросить прогресс. Попробуйте ещё раз.';
    }
  } finally {
    resetPending.value = false;
  }

  // После сброса кнопка открытия диалога исчезает вместе с активным прогрессом.
  if (!signal.aborted && !confirming.value && !canReset.value) {
    await nextTick();
    const button: unknown = practiceButton.value?.$el;
    if (button instanceof HTMLButtonElement) {
      button.focus({ preventScroll: true });
    }
  }
};

// При смене этапа возвращаемся к началу страницы.
watch(stage, () => {
  if (import.meta.client && !confirming.value) {
    window.scrollTo({ top: 0 });
  }
});
</script>

<template>
  <div class="lesson-flow">
    <template v-if="stage === 'theory'">
      <GrammarTheory :point="point" />
      <UiButton
        ref="practiceButton"
        :disabled="!canStart"
        size="lg"
        @click="start"
      >
        {{ starting ? 'Готовим практику…' : mode === 'manual' ? 'Пройти ещё раз' : 'Начать практику' }}
      </UiButton>
    </template>
    <template v-else-if="stage === 'practice' && turn">
      <UiButton
        :aria-controls="ruleId"
        :aria-expanded="showRule"
        variant="outline"
        @click="showRule = !showRule"
      >
        {{ showRule ? 'Скрыть правило' : 'Показать правило' }}
      </UiButton>
      <div
        v-show="showRule"
        :id="ruleId"
      >
        <GrammarTheory
          v-if="showRule"
          :point="point"
        />
      </div>
      <LessonPractice
        :key="turn.attemptId"
        :initial-turn="turn"
        :submission-paused="confirming"
        @finished="finish"
        @recover="recover"
      />
    </template>
    <LessonSummary
      v-else-if="result"
      :can-repeat="mode === 'manual'"
      :manual="manual"
      :result="result"
      :retry-disabled="!canStart"
      :retry-pending="starting"
      @retry="start"
    />
    <p
      v-if="startError"
      role="alert"
    >
      {{ startError }}
    </p>
    <p
      v-if="progressStatus === 'pending' && stage === 'theory' && !starting"
      role="status"
    >
      Загружаем прогресс темы…
    </p>
    <div
      v-else-if="progressStatus === 'error'"
      class="lesson-flow__progress-error"
    >
      <p role="alert">
        Не удалось загрузить прогресс темы.
      </p>
      <UiButton
        variant="outline"
        @click="refresh()"
      >
        Обновить прогресс
      </UiButton>
    </div>
    <LessonReset
      v-if="canReset || confirming"
      :confirming="confirming"
      :disabled="starting || (progressStatus !== 'success' && !confirming)"
      :error="resetError"
      :pending="resetPending"
      @cancel="cancelReset"
      @confirm="confirmReset"
      @request="requestReset"
    />
    <p
      v-if="resetError && !confirming"
      role="alert"
    >
      {{ resetError }}
    </p>
  </div>
</template>

<style lang="scss" scoped>
.lesson-flow {
  @apply flex flex-col items-start gap-8;

  &__progress-error {
    @apply flex flex-col items-start gap-3;
  }
}
</style>
