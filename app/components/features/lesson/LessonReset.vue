<script setup lang="ts">
import type { LessonResetProps } from './types';

const props = defineProps<LessonResetProps>();
const emit = defineEmits<{ request: []; confirm: []; cancel: [] }>();
const dialogId = useId();
const dialog = useTemplateRef<HTMLDialogElement>('dialog');
let trigger: HTMLButtonElement | undefined;

const request = (event: MouseEvent) => {
  if (event.currentTarget instanceof HTMLButtonElement) {
    trigger = event.currentTarget;
  }
  emit('request');
};

const cancel = () => {
  if (!props.pending) {
    emit('cancel');
  }
};

watch(() => props.confirming, (confirming) => {
  const element = dialog.value;
  if (confirming && element && !element.open) {
    element.showModal();
  } else if (!confirming && element?.open) {
    element.close();
    trigger?.focus({ preventScroll: true });
  }
}, { flush: 'post' });

onBeforeUnmount(() => {
  if (dialog.value?.open) {
    dialog.value.close();
  }
});
</script>

<template>
  <div class="lesson-reset">
    <UiButton
      :aria-controls="dialogId"
      :disabled="pending || disabled"
      aria-haspopup="dialog"
      variant="danger"
      @click="request"
    >
      Сбросить прогресс
    </UiButton>
    <dialog
      :id="dialogId"
      ref="dialog"
      :aria-labelledby="`${dialogId}-heading`"
      :aria-describedby="`${dialogId}-description`"
      :aria-busy="pending"
      class="lesson-reset__dialog"
      @cancel.prevent="cancel"
    >
      <div class="lesson-reset__body">
        <h2
          :id="`${dialogId}-heading`"
          class="lesson-reset__title"
        >
          Сбросить прогресс темы?
        </h2>
        <p :id="`${dialogId}-description`">
          Тема снова станет неизученной, а расписание повторений будет удалено. История попыток сохранится.
        </p>
        <p
          v-if="error"
          class="lesson-reset__error"
          role="alert"
        >
          {{ error }}
        </p>
        <div class="lesson-reset__actions">
          <UiButton
            :disabled="pending"
            variant="outline"
            @click="cancel"
          >
            Отмена
          </UiButton>
          <UiButton
            :disabled="pending"
            variant="danger"
            @click="emit('confirm')"
          >
            {{ pending ? 'Сбрасываем…' : 'Сбросить прогресс' }}
          </UiButton>
        </div>
      </div>
    </dialog>
  </div>
</template>

<style lang="scss" scoped>
:global(html:has(.lesson-reset__dialog[open])) {
  overflow: hidden;
}

.lesson-reset__dialog::backdrop {
  @apply bg-background/80;
}

.lesson-reset__dialog::-webkit-scrollbar {
  display: none;
}

.lesson-reset {
  &__dialog {
    @apply m-auto max-w-md overflow-y-auto overscroll-contain rounded-2xl border bg-card text-card-foreground shadow-xl;

    inline-size: calc(100% - 2rem);
    max-block-size: calc(100dvh - 2rem);
    scrollbar-width: none;
  }

  &__body {
    @apply flex flex-col gap-4 p-5;
  }

  &__title {
    @apply text-xl font-semibold;
  }

  &__error {
    @apply text-sm text-destructive;
  }

  &__actions {
    @apply flex flex-col gap-2 sm:flex-row sm:justify-end;
  }
}
</style>
