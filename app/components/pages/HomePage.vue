<script setup lang="ts">
import { ArrowRight } from '@lucide/vue';
import { ROUTE } from '#shared/routes';

const { ready, loggedIn } = useUserSession();
</script>

<template>
  <main class="home-page">
    <header class="home-page__brand">
      BUNPO / <span lang="ja">文法</span>
    </header>
    <section
      aria-labelledby="home-title"
      class="home-page__hero"
    >
      <h1
        id="home-title"
        class="home-page__title"
        lang="ja"
      >
        一日一歩。
      </h1>
      <p class="home-page__lead">
        Один шаг каждый день.
      </p>
      <p class="home-page__description">
        Изучай японскую грамматику в своём темпе: от понятной теории до практических упражнений.
      </p>
      <div
        v-if="ready"
        class="home-page__actions"
      >
        <UiButton
          class="home-page__cta"
          :to="{ name: loggedIn ? ROUTE.today : ROUTE.login }"
        >
          {{ loggedIn ? 'Начать обучение' : 'Войти' }}
          <ArrowRight
            :size="16"
            aria-hidden="true"
          />
        </UiButton>
        <p
          v-if="!loggedIn"
          class="home-page__register"
        >
          Нет аккаунта?
          <NuxtLink
            class="home-page__register-link"
            :to="{ name: ROUTE.register }"
          >
            Зарегистрироваться
          </NuxtLink>
        </p>
      </div>
    </section>
    <footer class="home-page__footer">
      <span lang="ja">日本語を少しずつ</span> — японский понемногу.
    </footer>
  </main>
</template>

<style lang="scss" scoped>
.home-page {
  @apply mx-auto flex min-h-dvh max-w-3xl flex-col gap-8 px-4 py-6 md:px-8 lg:px-12 lg:py-10;

  &__brand {
    @apply text-sm font-extrabold text-primary;
  }

  &__hero {
    @apply flex flex-1 flex-col justify-center gap-3 py-6 md:py-10;
  }

  &__title {
    @apply text-5xl leading-tight font-extrabold tracking-tight md:text-6xl lg:text-7xl;
  }

  &__lead {
    @apply text-xl font-bold text-primary md:text-2xl;
  }

  &__description {
    @apply max-w-sm text-muted-foreground;
  }

  &__actions {
    @apply mt-4 flex flex-col items-start gap-1;
  }

  &__cta {
    @apply w-full max-w-60 justify-between;
  }

  &__register {
    @apply text-sm text-muted-foreground;
  }

  &__register-link {
    @apply inline-flex items-center text-primary underline underline-offset-4 hover:no-underline
      focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring pointer-coarse:min-h-11;
  }

  &__footer {
    @apply border-t pt-4 text-sm text-muted-foreground;
  }
}
</style>
