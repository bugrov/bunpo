<script setup lang="ts">
import { LogOut } from '@lucide/vue';
import { ROUTE } from '#shared/routes';
import type { GrammarSummary } from '#shared/types';

const { clear } = useUserSession();
const { data: topics, status } = useFetch<GrammarSummary[]>('/api/grammar', { lazy: true });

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
    <section
      aria-labelledby="today-topics"
      class="today-page__topics"
    >
      <h2
        id="today-topics"
        class="today-page__heading"
      >
        Темы
      </h2>
      <p
        v-if="status === 'error'"
        role="alert"
      >
        Не удалось загрузить темы.
      </p>
      <ul
        v-else-if="topics?.length"
        class="today-page__list"
      >
        <li
          v-for="topic in topics"
          :key="topic.id"
        >
          <GrammarCard :topic="topic" />
        </li>
      </ul>
      <p v-else-if="status === 'success'">
        Тем пока нет.
      </p>
      <p
        v-else
        role="status"
      >
        Загружаем темы…
      </p>
    </section>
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

  &__topics {
    @apply flex w-full flex-col gap-4 pt-4;
  }

  &__heading {
    @apply text-2xl font-bold;
  }

  &__list {
    @apply flex flex-col gap-3;
  }
}
</style>
