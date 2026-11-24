<script setup lang="ts">
import { ArrowLeft } from '@lucide/vue';
import { useEventListener } from '@vueuse/core';
import { ROUTE } from '#shared/routes';
import { LEVELS } from '#shared/schemas/grammar';
import type { GrammarSummary, ProgressDto } from '#shared/types';

const { user } = useUserSession();
const key = computed(() => `grammar-catalog:${user.value?.id ?? 'guest'}`);
const { data, status, refresh } = useAsyncData(key, async (_app, { signal }) => {
  const [topics, progress] = await Promise.all([
    $fetch<GrammarSummary[]>('/api/grammar', { signal, retry: 0 }),
    $fetch<ProgressDto>('/api/progress', { signal, retry: 0 }),
  ]);

  return { topics, progress: progress.topics };
}, { lazy: true, dedupe: 'defer', getCachedData: () => undefined });

const groups = computed(() => LEVELS.flatMap((level) => {
  const topics = data.value?.topics.filter((topic) => topic.level === level);

  return topics?.length ? [{ level, topics }] : [];
}));

useEventListener('focus', () => {
  void refresh();
});
</script>

<template>
  <main class="grammar-page">
    <header class="grammar-page__header">
      <NuxtLink
        class="grammar-page__back"
        :to="{ name: ROUTE.today }"
      >
        <ArrowLeft
          :size="16"
          aria-hidden="true"
        />
        Сегодня
      </NuxtLink>
      <h1 class="grammar-page__title">
        Теория
      </h1>
    </header>

    <div
      v-if="status === 'error'"
      class="grammar-page__error"
    >
      <p role="alert">
        Не удалось загрузить темы и прогресс.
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
      Загружаем темы…
    </p>
    <p v-else-if="groups.length === 0">
      Тем пока нет.
    </p>
    <template v-else>
      <section
        v-for="group in groups"
        :key="group.level"
        :aria-labelledby="`grammar-level-${group.level}`"
      >
        <h2
          :id="`grammar-level-${group.level}`"
          class="grammar-page__level"
        >
          {{ group.level.toUpperCase() }}
        </h2>
        <ul class="grammar-page__list">
          <li
            v-for="topic in group.topics"
            :key="topic.id"
          >
            <GrammarCard
              :topic="topic"
              :progress="data?.progress[topic.id] ?? null"
            />
          </li>
        </ul>
      </section>
    </template>
  </main>
</template>

<style lang="scss" scoped>
.grammar-page {
  @apply mx-auto flex min-h-dvh max-w-3xl flex-col gap-8 px-4 py-6 md:px-8 lg:px-12 lg:py-10;

  &__header {
    @apply flex flex-col items-start gap-3;
  }

  &__error {
    @apply flex flex-col items-start gap-3;
  }

  &__back {
    @apply inline-flex min-h-9 items-center gap-2 text-sm font-medium text-primary underline-offset-4
      hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring pointer-coarse:min-h-11;
  }

  &__title {
    @apply text-3xl font-extrabold tracking-tight md:text-4xl;
  }

  &__list {
    @apply flex flex-col gap-3;
  }

  &__level {
    @apply mb-3 text-xl font-bold md:text-2xl;
  }
}
</style>
