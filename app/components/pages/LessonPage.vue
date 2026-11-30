<script setup lang="ts">
import { ArrowLeft } from '@lucide/vue';
import { useEventListener } from '@vueuse/core';
import { ROUTE } from '#shared/routes';
import type { GrammarTheory } from '#shared/types';

const route = useRoute();
const id = computed(() => String(route.params.id));
const { user, fetch: fetchSession } = useUserSession();
const verifyingSession = ref(false);
const verifySession = async () => {
  if (verifyingSession.value) {
    return;
  }
  verifyingSession.value = true;
  try {
    await fetchSession();
  } finally {
    verifyingSession.value = false;
  }
};
useEventListener('focus', () => { void verifySession(); });
const { data, status, error } = useFetch<GrammarTheory>(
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
    <header class="lesson-page__header">
      <NuxtLink
        class="lesson-page__back"
        :to="{ name: ROUTE.grammar }"
      >
        <ArrowLeft
          :size="16"
          aria-hidden="true"
        />
        Все темы
      </NuxtLink>
      <div
        v-show="status === 'success' && point"
        class="lesson-page__actions"
        :class="{ 'lesson-page__actions--verifying': verifyingSession }"
      >
        <FuriganaToggle />
        <LessonFavorite
          v-if="user"
          :key="`${user.id}:${id}`"
          :grammar-id="id"
          :user-id="user.id"
          @session-expired="verifySession()"
        />
      </div>
    </header>
    <p
      v-if="status === 'error'"
      role="alert"
    >
      {{ errorMessage }}
    </p>
    <template v-else-if="status === 'success' && point">
      <h1 class="lesson-page__title">
        <UiRuby :text="point.title" />
      </h1>
      <LessonFlow
        v-if="user"
        :key="`${user.id}:${point.id}`"
        :point="point"
        :class="{ 'lesson-page__flow--verifying': verifyingSession }"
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
:global(html:has(.lesson-page)) {
  scrollbar-width: none;
}

:global(html:has(.lesson-page)::-webkit-scrollbar) {
  display: none;
}

.lesson-page {
  @apply mx-auto flex min-h-dvh max-w-3xl flex-col gap-6 px-4 py-6 md:px-8 lg:px-12 lg:py-10;

  &__header {
    @apply flex flex-wrap items-start justify-between gap-x-3 gap-y-2 border-b pb-3;
  }

  &__back {
    @apply inline-flex min-h-9 items-center gap-2 text-sm font-medium text-primary underline-offset-4
      hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring pointer-coarse:min-h-11;
  }

  &__actions {
    @apply ml-auto flex max-w-full min-w-0 flex-wrap items-start justify-end gap-2;

    &--verifying {
      @apply invisible;
    }
  }

  &__flow {
    &--verifying {
      @apply invisible;
    }
  }

  &__title {
    @apply text-3xl font-extrabold tracking-tight md:text-4xl;
  }
}
</style>
