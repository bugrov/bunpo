<script setup lang="ts">
import type { GrammarTheory } from '#shared/types';
import { fetchErrorStatus } from '~/utils/errors';
import type { ReviewRuleProps } from './types';

const props = defineProps<ReviewRuleProps>();
const emit = defineEmits<{ recover: [] }>();
const pending = defineModel<boolean>('pending', { default: false });
const theory = shallowRef<GrammarTheory>();
const visible = ref(false);
const error = ref('');
const ruleId = useId();
const controller = new AbortController();
const { signal } = controller;

onScopeDispose(() => {
  controller.abort();
});

const toggleRule = async () => {
  if (pending.value) {
    return;
  }
  if (theory.value) {
    visible.value = !visible.value;

    return;
  }
  if (props.locked) {
    return;
  }

  pending.value = true;
  error.value = '';
  try {
    const id = encodeURIComponent(props.attemptId);
    const response = await $fetch<{ theory: GrammarTheory }>(`/api/attempts/${id}/rule`, {
      method: 'PUT', body: {}, retry: 0, signal,
    });
    signal.throwIfAborted();
    theory.value = response.theory;
    visible.value = true;
  } catch (cause) {
    if (signal.aborted) {
      return;
    }

    const code = fetchErrorStatus(cause);
    if (code === 404 || code === 409) {
      emit('recover');
    } else {
      error.value = 'Не удалось загрузить правило. Попробуйте ещё раз.';
    }
  } finally {
    pending.value = false;
  }
};
</script>

<template>
  <div class="review-rule">
    <UiButton
      :aria-controls="ruleId"
      :aria-expanded="visible"
      :disabled="pending || (locked && !theory)"
      variant="outline"
      @click="toggleRule"
    >
      {{ visible ? 'Скрыть правило' : 'Показать правило' }}
    </UiButton>
    <p
      v-if="error"
      role="alert"
    >
      {{ error }}
    </p>
    <div
      v-show="visible"
      :id="ruleId"
    >
      <GrammarTheory
        v-if="theory"
        :point="theory"
      />
    </div>
  </div>
</template>

<style lang="scss" scoped>
.review-rule {
  @apply flex flex-col items-start gap-4;
}
</style>
