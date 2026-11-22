<script setup lang="ts">
import { ROUTE } from '#shared/routes';
import type { GrammarSummary } from '#shared/types';

const { user, clear } = useUserSession();
const { data: topics, status } = useFetch<GrammarSummary[]>('/api/grammar', { lazy: true });

const logout = async () => {
  await clear();
  await navigateTo({ name: ROUTE.login });
};
</script>

<template>
  <main class="today-page">
    <h1 class="today-page__title">
      Сегодня
    </h1>
    <p class="today-page__greeting">
      Привет, {{ user?.displayName }}
    </p>
    <UiButton
      variant="outline"
      @click="logout"
    >
      Выйти
    </UiButton>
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
  @apply mx-auto flex min-h-dvh max-w-xl flex-col items-start gap-4 px-4 py-6 md:px-8 lg:max-w-2xl lg:px-12 lg:py-10;

  &__title {
    @apply text-4xl font-extrabold tracking-tight;
  }

  &__greeting {
    @apply text-lg text-muted-foreground;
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
