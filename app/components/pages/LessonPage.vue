<script setup lang="ts">
import { ROUTE } from '#shared/routes';
import type { GrammarPoint } from '#shared/types';

const route = useRoute();
const id = computed(() => String(route.params.id));
const { data, status, error } = useFetch<GrammarPoint>(
  () => `/api/grammar/${encodeURIComponent(id.value)}`,
  { key: () => `grammar:${id.value}`, lazy: true },
);
const point = computed(() => (data.value?.id === id.value ? data.value : undefined));
const errorMessage = computed(() => {
  switch (error.value?.status) {
    case 400:
      return 'Некорректный адрес урока.';
    case 404:
      return 'Тема не найдена.';
    default:
      return 'Не удалось загрузить урок.';
  }
});
</script>

<template>
  <main class="lesson-page">
    <NuxtLink
      class="lesson-page__back"
      :to="{ name: ROUTE.today }"
    >
      Все темы
    </NuxtLink>
    <p
      v-if="status === 'error'"
      role="alert"
    >
      {{ errorMessage }}
    </p>
    <template v-else-if="status === 'success' && point">
      <header class="lesson-page__header">
        <h1 class="lesson-page__title">
          <UiRuby :text="point.title" />
        </h1>
        <FuriganaToggle />
      </header>
      <LessonFlow
        :key="point.id"
        :point="point"
      />
    </template>
    <p
      v-else
      role="status"
    >
      Загружаем урок…
    </p>
  </main>
</template>

<style lang="scss" scoped>
.lesson-page {
  @apply mx-auto flex min-h-dvh max-w-3xl flex-col gap-6 px-4 py-6 md:px-8 lg:px-12 lg:py-10;

  &__back {
    @apply inline-flex items-center self-start text-primary underline-offset-4 hover:underline pointer-coarse:min-h-11;
  }

  &__header {
    @apply flex flex-wrap items-center justify-between gap-4;
  }

  &__title {
    @apply text-3xl font-extrabold tracking-tight md:text-4xl;
  }
}
</style>
