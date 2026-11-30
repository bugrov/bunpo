<script setup lang="ts">
import { GRAMMAR_SESSION_HEADER } from '#shared/utils/grammarSession';
import { fetchErrorStatus } from '~/utils/errors';
import type { LessonFavoriteEmits, LessonFavoriteProps } from './types';

const { grammarId, userId } = defineProps<LessonFavoriteProps>();
const emit = defineEmits<LessonFavoriteEmits>();
const url = `/api/grammar/${encodeURIComponent(grammarId)}/favorite`;
const headers = { [GRAMMAR_SESSION_HEADER]: userId };
const controller = new AbortController();
const { signal } = controller;
const { data, status, error } = useFetch<{ favorite: boolean }>(url, {
  key: `lesson-favorite:${useId()}`,
  lazy: true,
  dedupe: 'defer',
  getCachedData: () => undefined,
  retry: 0,
  headers,
  signal,
});

const pending = ref(false);
const retryValue = ref<boolean | null>(null);
const favorite = computed(() => status.value === 'success' && retryValue.value === null ? data.value?.favorite ?? null : null);
watch(error, (failure) => {
  if (!signal.aborted && fetchErrorStatus(failure) === 401) {
    emit('session-expired');
  }
});

onScopeDispose(() => {
  controller.abort();
});

const saveFavorite = async () => {
  const desired = retryValue.value ?? (favorite.value === null ? null : !favorite.value);
  if (pending.value || desired === null) {
    return;
  }
  pending.value = true;
  try {
    const updated = await $fetch<{ favorite: boolean }>(url, { method: 'PUT', body: { favorite: desired }, headers, signal, retry: 0 });
    if (!signal.aborted) {
      data.value = updated;
      retryValue.value = null;
    }
  } catch (error) {
    if (!signal.aborted) {
      if (fetchErrorStatus(error) === 401) {
        data.value = undefined;
        retryValue.value = null;
        emit('session-expired');
      } else {
        retryValue.value = desired;
      }
    }
  } finally {
    pending.value = false;
  }
};
</script>

<template>
  <div class="lesson-favorite">
    <GrammarFavoriteButton
      :favorite="favorite"
      :pending="pending"
      :retry="retryValue !== null"
      :aria-busy="status === 'pending' || undefined"
      @click="saveFavorite()"
    />
    <p
      v-if="retryValue !== null"
      class="lesson-favorite__notice"
      role="status"
    >
      Не удалось подтвердить изменение избранного. Нажмите звёздочку ещё раз.
    </p>
  </div>
</template>

<style lang="scss" scoped>
.lesson-favorite {
  @apply flex min-w-0 flex-col items-end gap-1;

  &__notice {
    @apply max-w-44 text-right text-sm text-muted-foreground;
  }
}
</style>
