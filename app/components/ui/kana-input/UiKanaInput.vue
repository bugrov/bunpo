<script setup lang="ts">
import type { UiKanaInputProps } from './types';

const model = defineModel<string>({ default: '' });

defineProps<UiKanaInputProps>();

// Ромадзи превращается в кану. Во время композиции японского IME ничего не трогаем: он сам подставляет текст.
const onInput = (event: Event) => {
  const input = event.target;

  if (!(input instanceof HTMLInputElement) || (event instanceof InputEvent && event.isComposing)) {
    return;
  }

  const selection = input.selectionStart ?? input.value.length;
  const prefix = toKanaLive(input.value.slice(0, selection));
  const converted = prefix + input.value.slice(selection);

  if (converted !== input.value) {
    input.value = converted;
    input.setSelectionRange(prefix.length, prefix.length);
  }

  model.value = converted;
};

// Enter, которым подтверждают композицию IME, не должен отправлять форму.
const onEnter = (event: KeyboardEvent) => {
  if (event.isComposing) {
    event.preventDefault();
  }
};
</script>

<template>
  <UiInput
    :invalid="invalid"
    :model-value="model"
    autocapitalize="off"
    autocomplete="off"
    autocorrect="off"
    lang="ja"
    spellcheck="false"
    @input="onInput"
    @keydown.enter="onEnter"
  />
</template>
