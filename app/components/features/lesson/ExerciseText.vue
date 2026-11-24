<script setup lang="ts">
import type { ExerciseTextProps } from './types';

const props = withDefaults(defineProps<ExerciseTextProps>(), { kind: 'translation' });

const hint = computed(() => {
  const match = /^(.+?)\s+Слова:\s+(.+)$/su.exec(props.text);
  const words = match?.[2]?.split(';').map((word) => word.trim()).filter(Boolean) ?? [];

  return {
    prompt: words.length ? match?.[1]?.trimEnd() ?? props.text : props.text,
    words: words.map((entry) => {
      const separator = entry.indexOf(' — ');
      const word = separator === -1 ? entry : entry.slice(0, separator);

      return {
        // Чтение в скобках уже задано автором. Передаём его UiRuby в штатной разметке.
        text: word.replace(/^([^{}|（）]+)（([\u3040-\u30ff]+)）$/u, '{$1|$2}'),
        definition: separator === -1 ? '' : entry.slice(separator),
      };
    }),
  };
});
</script>

<template>
  <component
    :is="kind === 'choice' ? 'legend' : 'p'"
    class="exercise-text"
    :class="`exercise-text--${kind}`"
  >
    <UiRuby
      v-if="kind === 'choice'"
      :text="hint.prompt"
    />
    <template v-else>{{ hint.prompt }}</template>
  </component>
  <div
    v-if="hint.words.length"
    class="exercise-text__vocabulary"
  >
    <p class="exercise-text__label">
      Слова:
    </p>
    <ul class="exercise-text__words">
      <li
        v-for="({ text: word, definition }, index) in hint.words"
        :key="index"
      >
        <UiRuby
          class="exercise-text__word"
          :text="word"
        />{{ definition }}
      </li>
    </ul>
  </div>
</template>

<style lang="scss" scoped>
.exercise-text {
  @apply wrap-anywhere;

  &--choice {
    @apply mb-1 text-xl font-semibold;
  }

  &--translate {
    @apply text-2xl;
  }

  &--translation {
    @apply text-sm text-muted-foreground;
  }

  &__vocabulary {
    @apply min-w-0 rounded-lg bg-muted/40 px-3 py-2 text-sm/6 text-muted-foreground wrap-anywhere;
  }

  &__label {
    @apply text-xs font-semibold;
  }

  &__words {
    @apply list-disc space-y-1 pt-2 ps-4 leading-8;
  }

  &__word {
    @apply text-base;

    --ui-ruby-reading-size: var(--text-xs);
  }
}
</style>
