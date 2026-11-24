<script setup lang="ts">
import { CircleCheck, Clock, LogOut, RotateCcw } from '@lucide/vue';
import { useEventListener } from '@vueuse/core';
import { ROUTE } from '#shared/routes';
import type { ProgressDto } from '#shared/types';

const { user, clear } = useUserSession();
const key = computed(() => `today-progress:${user.value?.id ?? 'guest'}`);
const { data: progress, status, refresh } = useFetch<ProgressDto>('/api/progress', {
  key,
  lazy: true,
  retry: 0,
  dedupe: 'defer',
  getCachedData: () => undefined,
});

const metrics = [
  { key: 'learned', label: 'Изучено', icon: CircleCheck },
  { key: 'due', label: 'Повторить', icon: RotateCcw },
  { key: 'inProgress', label: 'В процессе', icon: Clock },
] as const;

const reviewDate = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'long', timeStyle: 'short' });

useEventListener('focus', () => {
  void refresh();
});

const logout = async () => {
  await clear();
  await navigateTo({ name: ROUTE.login });
};
</script>

<template>
  <main class="today-page">
    <header class="today-page__header">
      <span class="today-page__brand">Bunpo</span>
      <UiButton
        size="sm"
        variant="outline"
        @click="logout"
      >
        <LogOut
          :size="16"
          aria-hidden="true"
        />
        Выйти
      </UiButton>
    </header>
    <div class="today-page__welcome">
      <h1
        class="today-page__title"
        lang="ja"
      >
        おかえりなさい！
      </h1>
      <p class="today-page__greeting">
        С возвращением! Продолжим изучать японский?
      </p>
    </div>
    <div class="today-page__actions">
      <UiButton :to="{ name: ROUTE.grammar }">
        Изучать темы
      </UiButton>
      <UiButton
        v-if="status === 'success' && progress?.dueTopics.length"
        :to="{ name: ROUTE.review }"
        variant="outline"
      >
        Начать повторение
      </UiButton>
    </div>
    <div
      v-if="status === 'error'"
      class="today-page__error"
    >
      <p role="alert">
        Не удалось загрузить прогресс.
      </p>
      <UiButton
        variant="outline"
        @click="refresh()"
      >
        Повторить загрузку
      </UiButton>
    </div>
    <p
      v-else-if="status !== 'success'"
      role="status"
    >
      Загружаем прогресс…
    </p>
    <template v-else-if="progress">
      <ul
        aria-label="Прогресс"
        class="today-page__metrics"
      >
        <li
          v-for="metric in metrics"
          :key="metric.key"
        >
          <UiCard>
            <dl class="today-page__metric">
              <dt class="today-page__metric-label">
                <component
                  :is="metric.icon"
                  :size="16"
                  aria-hidden="true"
                  class="today-page__metric-icon"
                />
                {{ metric.label }}
              </dt>
              <dd class="today-page__metric-value">
                {{ progress.counts[metric.key] }}
              </dd>
            </dl>
          </UiCard>
        </li>
      </ul>
      <section
        aria-labelledby="today-review"
        class="today-page__review"
      >
        <h2
          id="today-review"
          class="today-page__heading"
        >
          Повторить сейчас
        </h2>
        <ul
          v-if="progress.dueTopics.length"
          class="today-page__list"
        >
          <li
            v-for="{ topic } in progress.dueTopics"
            :key="topic.id"
          >
            <GrammarCard
              :topic="topic"
              :progress="progress.topics[topic.id]"
            />
          </li>
        </ul>
        <p
          v-else
          class="today-page__schedule-note"
        >
          Пока нет тем, которые пора повторить.
        </p>
      </section>
      <section
        v-if="progress.nextReview"
        aria-labelledby="today-next-review"
        class="today-page__review"
      >
        <h2
          id="today-next-review"
          class="today-page__heading"
        >
          Ближайшее повторение
        </h2>
        <GrammarCard
          :topic="progress.nextReview.topic"
          :progress="progress.topics[progress.nextReview.topic.id]"
          informational
        />
        <p class="today-page__schedule-note">
          <time :datetime="progress.nextReview.dueAt">
            {{ reviewDate.format(new Date(progress.nextReview.dueAt)) }}
          </time>
        </p>
      </section>
    </template>
  </main>
</template>

<style lang="scss" scoped>
.today-page {
  @apply mx-auto flex min-h-dvh max-w-3xl flex-col items-start gap-4 px-4 py-6 md:px-8 lg:px-12 lg:py-10;

  &__header {
    @apply flex w-full items-center justify-between gap-3;
  }

  &__brand {
    @apply text-lg font-extrabold text-primary;
  }

  &__welcome {
    @apply flex flex-col gap-1;
  }

  &__title {
    @apply text-3xl leading-tight font-extrabold tracking-tight md:text-4xl;
  }

  &__greeting {
    @apply text-muted-foreground;
  }

  &__actions {
    @apply flex flex-wrap items-start gap-3;
  }

  &__error {
    @apply flex flex-col items-start gap-3;
  }

  &__metrics {
    @apply grid w-full grid-cols-1 gap-3 md:grid-cols-3 lg:gap-4;
  }

  &__metric {
    @apply flex items-center justify-between gap-3 md:flex-col md:items-start;
  }

  &__metric-label {
    @apply flex items-center gap-2 text-sm font-medium text-muted-foreground;
  }

  &__metric-icon {
    @apply shrink-0 text-primary;
  }

  &__metric-value {
    @apply text-2xl font-bold tabular-nums md:text-3xl;
  }

  &__review {
    @apply flex w-full flex-col gap-4 pt-4;
  }

  &__heading {
    @apply text-2xl font-bold;
  }

  &__list {
    @apply flex flex-col gap-3;
  }

  &__schedule-note {
    @apply text-muted-foreground;
  }
}
</style>
