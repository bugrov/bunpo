<script setup lang="ts">
import { LESSON_SIZE, pickExercises } from '#shared/utils/lessonSession';
import type { Exercise, LessonResult } from '#shared/types';
import type { LessonFlowEmits, LessonFlowProps, LessonStage } from './types';

const props = defineProps<LessonFlowProps>();
const emit = defineEmits<LessonFlowEmits>();

const stage = ref<LessonStage>('theory');
const exercises = ref<Exercise[]>([]);
const result = ref<LessonResult>();
const showRule = ref(false);
const ruleId = useId();

const start = () => {
  exercises.value = pickExercises(props.point.exercises, LESSON_SIZE);
  result.value = undefined;
  showRule.value = false;
  stage.value = 'practice';
};

const completeTheory = () => {
  start();
  emit('theoryCompleted');
};

const finish = (value: LessonResult) => {
  result.value = value;
  stage.value = 'result';
};

// При смене этапа возвращаемся к началу страницы.
watch(stage, () => {
  if (import.meta.client) {
    window.scrollTo({ top: 0 });
  }
});
</script>

<template>
  <div class="lesson-flow">
    <template v-if="stage === 'theory'">
      <GrammarTheory :point="point" />
      <UiButton
        size="lg"
        @click="completeTheory"
      >
        Начать практику
      </UiButton>
    </template>
    <template v-else-if="stage === 'practice'">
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
        :exercises="exercises"
        @finished="finish"
      />
    </template>
    <LessonSummary
      v-else-if="result"
      :result="result"
      @retry="start"
    />
  </div>
</template>

<style lang="scss" scoped>
.lesson-flow {
  @apply flex flex-col items-start gap-8;
}
</style>
