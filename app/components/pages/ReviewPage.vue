<script setup lang="ts">
import { ArrowLeft } from '@lucide/vue';
import { ROUTE } from '#shared/routes';
import { lessonGradeLabels } from '~/utils/lessonGradeLabels';
import { useReviewSession } from '../features/review-session/useReviewSession';

const { position, total, current, turn, practiceKey, completed, result, loading, error, empty, done, retry, openCurrent, finishTopic, nextTopic }
  = useReviewSession();
const rulePending = ref(false);
const practice = useTemplateRef('practice');
</script>

<template>
  <main class="review-page">
    <header class="review-page__header">
      <NuxtLink
        class="review-page__back"
        :to="{ name: ROUTE.today }"
      >
        <ArrowLeft
          :size="16"
          aria-hidden="true"
        />
        Сегодня
      </NuxtLink>
      <FuriganaToggle v-if="current" />
    </header>
    <h1 class="review-page__title">
      Повторения
    </h1>

    <div
      v-if="error"
      class="review-page__error"
    >
      <p role="alert">
        {{ error }}
      </p>
      <UiButton
        variant="outline"
        @click="retry"
      >
        Повторить загрузку
      </UiButton>
    </div>
    <p
      v-else-if="loading"
      role="status"
    >
      Загружаем повторения…
    </p>
    <p v-if="empty">
      На сегодня повторений нет.
    </p>
    <UiCard v-else-if="done">
      <template #header>
        <h2>Итог повторений</h2>
      </template>
      <div class="review-page__summary">
        <p>Повторено тем: {{ completed.length }}</p>
        <p v-if="total > completed.length">
          Пропущено тем: {{ total - completed.length }}
        </p>
        <ul
          v-if="completed.length"
          aria-label="Результаты по темам"
          class="review-page__results"
        >
          <li
            v-for="item in completed"
            :key="item.topic.id"
            class="review-page__result"
          >
            <UiRuby :text="item.topic.title" />
            <UiBadge>{{ lessonGradeLabels[item.result.grade] }}</UiBadge>
          </li>
        </ul>
        <UiButton :to="{ name: ROUTE.today }">
          Вернуться на «Сегодня»
        </UiButton>
      </div>
    </UiCard>
    <section
      v-else-if="current"
      aria-labelledby="review-topic"
      class="review-page__topic"
    >
      <p class="review-page__position">
        Тема {{ position + 1 }} из {{ total }}
      </p>
      <h2
        id="review-topic"
        class="review-page__topic-title"
      >
        <UiRuby :text="current.topic.title" />
      </h2>
      <div
        v-if="result"
        class="review-page__summary"
      >
        <p>Верно с первой попытки: {{ result.firstTryCorrect }} из {{ result.total }}</p>
        <p>Оценка: {{ lessonGradeLabels[result.grade] }}</p>
        <UiButton @click="nextTopic">
          {{ position + 1 < total ? 'Следующая тема' : 'К итогам' }}
        </UiButton>
      </div>
      <template v-else-if="turn">
        <ReviewRule
          :key="`rule-${practiceKey}`"
          v-model:pending="rulePending"
          :attempt-id="turn.attemptId"
          :locked="loading || practice?.canRequestRule === false"
          @recover="openCurrent(true)"
        />
        <LessonPractice
          :key="practiceKey"
          ref="practice"
          :initial-turn="turn"
          :submission-paused="rulePending || loading"
          @finished="finishTopic"
          @recover="openCurrent(true)"
        />
      </template>
    </section>
  </main>
</template>

<style lang="scss" scoped>
:global(html:has(.review-page)) {
  scrollbar-width: none;
}

:global(html:has(.review-page)::-webkit-scrollbar) {
  display: none;
}

.review-page {
  @apply mx-auto flex min-h-dvh max-w-3xl flex-col gap-6 px-4 py-6 md:px-8 lg:px-12 lg:py-10;

  &__header {
    @apply flex flex-wrap items-center justify-between gap-3 border-b pb-3;
  }

  &__back {
    @apply inline-flex min-h-9 items-center gap-2 text-sm font-medium text-primary underline-offset-4
      hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring pointer-coarse:min-h-11;
  }

  &__title {
    @apply text-3xl font-extrabold tracking-tight md:text-4xl;
  }

  &__error {
    @apply flex flex-col items-start gap-3;
  }

  &__topic {
    @apply flex flex-col gap-4 md:gap-6;
  }

  &__position {
    @apply text-sm font-medium text-muted-foreground;
  }

  &__topic-title {
    @apply text-2xl font-bold;
  }

  &__summary {
    @apply flex flex-col items-start gap-3;
  }

  &__results {
    @apply flex w-full flex-col gap-2;
  }

  &__result {
    @apply flex flex-wrap items-center justify-between gap-2;
  }
}
</style>
