<script setup lang="ts">
import type { GrammarTheoryProps } from './types';

defineProps<GrammarTheoryProps>();
</script>

<template>
  <article class="grammar-theory">
    <section class="grammar-theory__section">
      <h2 class="grammar-theory__heading">
        Как образуется
      </h2>
      <ul class="grammar-theory__list">
        <li
          v-for="line in point.formation"
          :key="line"
        >
          <UiRuby :text="line" />
        </li>
      </ul>
    </section>

    <section class="grammar-theory__section">
      <h2 class="grammar-theory__heading">
        Объяснение
      </h2>
      <p class="grammar-theory__text">
        {{ point.explanation }}
      </p>
    </section>

    <section class="grammar-theory__section">
      <h2 class="grammar-theory__heading">
        Примеры
      </h2>
      <ul class="grammar-theory__examples">
        <li
          v-for="example in point.examples"
          :key="example.jp"
          class="grammar-theory__example"
        >
          <p class="grammar-theory__jp">
            <UiRuby :text="example.jp" />
          </p>
          <p class="grammar-theory__ru">
            {{ example.ru }}
          </p>
          <p
            v-if="example.note"
            class="grammar-theory__note"
          >
            {{ example.note }}
          </p>
        </li>
      </ul>
    </section>

    <section class="grammar-theory__section">
      <h2 class="grammar-theory__heading">
        Диалог
      </h2>
      <ul
        v-for="(dialogue, dialogueIndex) in point.dialogues"
        :key="dialogueIndex"
        class="grammar-theory__dialogue"
      >
        <li
          v-for="(line, lineIndex) in dialogue.lines"
          :key="lineIndex"
          class="grammar-theory__line"
        >
          <span class="grammar-theory__speaker">{{ line.speaker }}</span>
          <div>
            <p class="grammar-theory__jp">
              <UiRuby :text="line.jp" />
            </p>
            <p class="grammar-theory__ru">
              {{ line.ru }}
            </p>
          </div>
        </li>
      </ul>
    </section>

    <section
      v-if="point.pitfalls.length > 0"
      class="grammar-theory__section"
    >
      <h2 class="grammar-theory__heading">
        На что обратить внимание
      </h2>
      <ul class="grammar-theory__list">
        <li
          v-for="pitfall in point.pitfalls"
          :key="pitfall"
        >
          {{ pitfall }}
        </li>
      </ul>
    </section>
  </article>
</template>

<style lang="scss" scoped>
.grammar-theory {
  @apply flex flex-col gap-8;

  &__section {
    @apply flex flex-col gap-3;
  }

  &__heading {
    @apply text-xl font-bold tracking-tight;
  }

  &__list {
    @apply flex list-disc flex-col gap-2 pl-5 text-lg;
  }

  &__text {
    @apply whitespace-pre-line text-base leading-relaxed text-foreground;
  }

  &__examples {
    @apply flex flex-col gap-3;
  }

  &__example {
    @apply rounded-xl border bg-card px-4 py-3;
  }

  &__jp {
    @apply text-xl;
  }

  &__ru {
    @apply text-sm text-muted-foreground;
  }

  &__note {
    @apply mt-1 text-sm text-primary;
  }

  &__dialogue {
    @apply flex flex-col gap-3 rounded-xl border bg-card px-4 py-3;
  }

  &__line {
    @apply flex items-start gap-3;
  }

  &__speaker {
    @apply flex size-7 shrink-0 items-center justify-center rounded-full bg-secondary text-sm font-bold;
  }
}
</style>
