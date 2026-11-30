<script setup lang="ts">
import { ArrowLeft } from '@lucide/vue';
import { useEventListener } from '@vueuse/core';
import { ROUTE } from '#shared/routes';
import { LEVELS } from '#shared/schemas/grammar';
import type { GrammarCatalogQuery, GrammarCatalogResponse, StudyStatus } from '#shared/types';
import { GRAMMAR_SESSION_HEADER } from '#shared/utils/grammarSession';
import { fetchErrorStatus } from '~/utils/errors';
import type { GrammarCatalogFilters, GrammarFavoriteWrite } from './grammar/types';

const defaultFilters = (): GrammarCatalogFilters => ({
  level: '', studyStatus: '', favoritesOnly: false,
});
const studyLabels: Record<StudyStatus, string> = { fresh: 'Не изучено', started: 'В процессе', learned: 'Изучено' };
const filters = ref(defaultFilters());
const query = computed<GrammarCatalogQuery>(() => ({
  ...(filters.value.level && { level: filters.value.level }),
  ...(filters.value.studyStatus && { studyStatus: filters.value.studyStatus }),
  ...(filters.value.favoritesOnly && { favoritesOnly: true }),
}));
const hasFilters = computed(() => Object.keys(query.value).length > 0);

const { user, fetch: fetchSession } = useUserSession();
const userId = computed(() => user.value?.id);
const verifyingSession = ref(false);
let refreshDepth = 0;
const readPage = (selection: GrammarCatalogQuery, owner: string | undefined, signal: AbortSignal) =>
  $fetch<GrammarCatalogResponse>('/api/grammar', {
    query: selection, headers: owner ? { [GRAMMAR_SESSION_HEADER]: owner } : undefined, signal, retry: 0,
  });
const sameAvailability = (first: GrammarCatalogResponse, second: GrammarCatalogResponse) =>
  first.availability.progress === second.availability.progress && first.availability.favorites === second.availability.favorites;
const appendPage = (current: GrammarCatalogResponse, next: GrammarCatalogResponse): GrammarCatalogResponse => {
  const seen = new Set(current.items.map(({ topic }) => topic.id));
  const items = next.items.filter(({ topic }) => {
    if (seen.has(topic.id)) {
      return false;
    }
    seen.add(topic.id);

    return true;
  });

  return { ...next, items: [...current.items, ...items] };
};
const { data, status, error, refresh, clear } = useAsyncData(`grammar-catalog:${useId()}`, async (_app, { signal }) => {
  const selection = query.value;
  const owner = userId.value;
  const depth = refreshDepth;
  let result = await readPage(selection, owner, signal);
  signal.throwIfAborted();
  const cursors = new Set<string>();
  while (result.items.length < depth && result.nextCursor && !cursors.has(result.nextCursor)) {
    const after = result.nextCursor;
    cursors.add(after);
    try {
      const next = await readPage({ ...selection, after }, owner, signal);
      signal.throwIfAborted();
      if (!sameAvailability(result, next)) {
        return await readPage(selection, owner, signal);
      }
      result = appendPage(result, next);
    } catch (error) {
      if (fetchErrorStatus(error) === 409 && !signal.aborted) {
        return await readPage(selection, owner, signal);
      }
      throw error;
    }
  }

  return result;
}, { lazy: true, dedupe: 'defer', getCachedData: () => undefined });

const page = shallowRef(data.value);
const moreRequest = shallowRef<AbortController>();
const moreError = ref(false);
const favoriteWrites = shallowReactive(new Map<string, GrammarFavoriteWrite>());
const results = useTemplateRef<HTMLElement>('results');
const list = useTemplateRef<HTMLUListElement>('list');
const levelId = useId();
const statusId = useId();

watch(data, (result) => {
  if (result) {
    page.value = result;
  }
}, { flush: 'sync' });

const cancelMore = () => {
  moreRequest.value?.abort();
  moreRequest.value = undefined;
  moreError.value = false;
};

const reload = (depth = 0) => {
  cancelMore();
  refreshDepth = depth;

  return refresh();
};

watch([userId, query], ([owner], [previousOwner]) => {
  page.value = undefined;
  if (owner !== previousOwner) {
    favoriteWrites.clear();
    if (hasFilters.value) {
      filters.value = defaultFilters();

      return;
    }
  }
  clear();
  cancelMore();
  if (owner) {
    void reload();
  }
}, { flush: 'sync' });

const verifySession = async (refreshCatalog = false) => {
  if (verifyingSession.value) {
    return;
  }
  const owner = userId.value;
  verifyingSession.value = true;
  try {
    await fetchSession();
    if (refreshCatalog && owner && owner === userId.value && status.value !== 'pending') {
      void reload(page.value?.items.length);
    }
  } finally {
    verifyingSession.value = false;
  }
};

const discardSessionData = () => {
  page.value = undefined;
  favoriteWrites.clear();
  cancelMore();
  void verifySession();
};

watch(error, (failure) => {
  if (fetchErrorStatus(failure) === 401) {
    discardSessionData();
  }
});

const loadMore = async (event: MouseEvent) => {
  const current = page.value;
  if (!current?.nextCursor || moreRequest.value || status.value === 'pending' || verifyingSession.value) {
    return;
  }
  const request = new AbortController();
  moreRequest.value = request;
  moreError.value = false;
  const button = event.currentTarget;
  try {
    const next = await readPage({ ...query.value, after: current.nextCursor }, userId.value, request.signal);
    if (request.signal.aborted) {
      return;
    }
    if (!sameAvailability(current, next)) {
      await reload();

      return;
    }
    const restoreFocus = document.activeElement === button;
    page.value = appendPage(current, next);
    if (restoreFocus) {
      await nextTick();
      if (moreRequest.value === request && (document.activeElement === button || document.activeElement === document.body)) {
        (list.value?.children[current.items.length]?.querySelector('a') ?? results.value)?.focus();
      }
    }
  } catch (error) {
    if (!request.signal.aborted) {
      if (fetchErrorStatus(error) === 409) {
        await reload();
      } else if (fetchErrorStatus(error) === 401) {
        discardSessionData();
      } else {
        moreError.value = true;
      }
    }
  } finally {
    if (moreRequest.value === request) {
      moreRequest.value = undefined;
    }
  }
};

const saveFavorite = async (id: string, favorite: boolean | null) => {
  const previousWrite = favoriteWrites.get(id);
  const owner = userId.value;
  if (!owner || verifyingSession.value || previousWrite?.pending || (favorite === null && !previousWrite)) {
    return;
  }
  const write = { favorite: previousWrite?.favorite ?? !favorite, pending: true };
  favoriteWrites.set(id, write);
  const focus = document.activeElement;
  const hadFocus = focus?.closest('[data-topic-id]')?.getAttribute('data-topic-id') === id;
  let updated: boolean;
  try {
    ({ favorite: updated } = await $fetch<{ favorite: boolean }>(`/api/grammar/${encodeURIComponent(id)}/favorite`, {
      method: 'PUT', body: { favorite: write.favorite }, headers: { [GRAMMAR_SESSION_HEADER]: owner }, retry: 0,
    }));
  } catch (error) {
    if (favoriteWrites.get(id) === write) {
      if (fetchErrorStatus(error) === 401) {
        discardSessionData();
      } else {
        favoriteWrites.set(id, { ...write, pending: false });
      }
    }

    return;
  }
  if (favoriteWrites.get(id) !== write) {
    return;
  }
  favoriteWrites.delete(id);
  cancelMore();
  const current = page.value;
  const index = current?.items.findIndex(({ topic }) => topic.id === id) ?? -1;
  const removing = !updated && filters.value.favoritesOnly && current?.availability.favorites;
  if (current && index >= 0) {
    if (removing) {
      page.value = { ...current, total: current.total - 1, items: current.items.filter(({ topic }) => topic.id !== id) };
    } else {
      page.value = { ...current, items: current.items.map((item) => item.topic.id === id ? { ...item, favorite: updated } : item) };
    }
  }
  // Чтение, начатое до сохранения, может содержать старую закладку.
  if (filters.value.favoritesOnly || status.value === 'pending') {
    refreshDepth = 0;
    void refresh({ dedupe: 'cancel' });
  }
  if (removing && index >= 0 && hadFocus) {
    await nextTick();
    if (document.activeElement === focus || document.activeElement === document.body) {
      (list.value?.children[index]?.querySelector('a') ?? results.value)?.focus();
    }
  }
};

const partialMessage = computed(() => {
  const availability = page.value?.availability;
  if (!availability) {
    return '';
  }
  const messages = [];
  if (!availability.progress) {
    messages.push('Прогресс недоступен. Фильтр по статусу временно отключён.');
  }
  if (!availability.favorites) {
    messages.push('Избранное недоступно. Фильтр «Только избранное» временно отключён.');
  }

  return messages.join(' ');
});

const appliedStatus = computed(() => Boolean(filters.value.studyStatus && page.value?.availability.progress));
const appliedFavorites = computed(() => Boolean(filters.value.favoritesOnly && page.value?.availability.favorites));
const emptyFavorites = computed(() => appliedFavorites.value && !filters.value.level && !appliedStatus.value);
const hasAppliedFilters = computed(() => Boolean(filters.value.level) || appliedStatus.value || appliedFavorites.value);
const writeFailed = computed(() => [...favoriteWrites.values()].some(({ pending }) => !pending));

useEventListener('focus', () => { void verifySession(true); });
onScopeDispose(() => {
  cancelMore();
  favoriteWrites.clear();
  clear();
});
</script>

<template>
  <main class="grammar-page">
    <header class="grammar-page__header">
      <NuxtLink
        class="grammar-page__back"
        :to="{ name: ROUTE.today }"
      >
        <ArrowLeft
          :size="16"
          aria-hidden="true"
        />
        Сегодня
      </NuxtLink>
      <h1 class="grammar-page__title">
        Теория
      </h1>
    </header>

    <div class="grammar-page__filters">
      <div class="grammar-page__field">
        <UiLabel :for="levelId">
          Уровень JLPT
        </UiLabel>
        <UiSelect
          :id="levelId"
          v-model="filters.level"
        >
          <option value="">
            Все уровни
          </option>
          <option
            v-for="level in LEVELS"
            :key="level"
            :value="level"
          >
            {{ level.toUpperCase() }}
          </option>
        </UiSelect>
      </div>
      <div class="grammar-page__field">
        <UiLabel :for="statusId">
          Статус изучения
        </UiLabel>
        <UiSelect
          :id="statusId"
          v-model="filters.studyStatus"
          :disabled="page?.availability.progress === false"
        >
          <option value="">
            Все статусы
          </option>
          <option
            v-for="(label, value) in studyLabels"
            :key="value"
            :value="value"
          >
            {{ label }}
          </option>
        </UiSelect>
      </div>
      <UiButton
        size="sm"
        :variant="filters.favoritesOnly ? 'primary' : 'outline'"
        :aria-pressed="filters.favoritesOnly"
        :disabled="page?.availability.favorites === false"
        @click="filters.favoritesOnly = !filters.favoritesOnly"
      >
        Только избранное
      </UiButton>
    </div>

    <div
      v-if="status === 'error' || partialMessage"
      class="grammar-page__notice"
    >
      <p role="alert">
        {{ status === 'error' ? (page ? 'Не удалось обновить темы.' : 'Не удалось загрузить темы.') : partialMessage }}
      </p>
      <UiButton
        variant="outline"
        size="sm"
        :disabled="status === 'pending'"
        @click="reload()"
      >
        Повторить загрузку
      </UiButton>
    </div>
    <p
      v-if="writeFailed"
      class="grammar-page__notice"
      role="status"
    >
      Не удалось подтвердить изменение избранного. Нажмите звёздочку ещё раз.
    </p>
    <p
      v-if="!page && status !== 'error'"
      role="status"
    >
      Загружаем темы…
    </p>
    <section
      v-if="page"
      ref="results"
      class="grammar-page__results"
      :class="{ 'grammar-page__results--verifying': verifyingSession }"
      aria-label="Темы грамматики"
      tabindex="-1"
    >
      <p
        class="grammar-page__count"
        role="status"
      >
        Найдено тем: {{ page.total }}
      </p>
      <ul
        v-if="page.items.length"
        ref="list"
        class="grammar-page__list"
      >
        <li
          v-for="{ topic, progress, favorite } in page.items"
          :key="topic.id"
          :data-topic-id="topic.id"
        >
          <GrammarCard
            :topic="topic"
            :progress="page.availability.progress ? progress : undefined"
          >
            <template #action>
              <GrammarFavoriteButton
                :favorite="favoriteWrites.get(topic.id)?.pending === false ? null : favorite"
                :pending="favoriteWrites.get(topic.id)?.pending"
                :retry="favoriteWrites.get(topic.id)?.pending === false"
                @click="saveFavorite(topic.id, favorite)"
              />
            </template>
          </GrammarCard>
        </li>
      </ul>
      <template v-else>
        <p>{{ emptyFavorites ? 'В избранном пока нет тем.' : hasAppliedFilters ? 'По выбранным фильтрам тем нет.' : 'Тем пока нет.' }}</p>
        <UiButton
          v-if="hasFilters"
          size="sm"
          variant="outline"
          class="grammar-page__action"
          @click="filters = defaultFilters()"
        >
          {{ emptyFavorites ? 'Все темы' : 'Сбросить фильтры' }}
        </UiButton>
      </template>
      <p
        v-if="moreError"
        role="alert"
      >
        Не удалось загрузить следующие темы. Попробуйте ещё раз.
      </p>
      <UiButton
        v-if="page.hasMore"
        class="grammar-page__action"
        variant="outline"
        :aria-disabled="Boolean(moreRequest) || status === 'pending' || undefined"
        @click="loadMore"
      >
        Показать ещё
      </UiButton>
    </section>
  </main>
</template>

<style lang="scss" scoped>
.grammar-page {
  @apply mx-auto flex min-h-dvh max-w-3xl flex-col gap-6 px-4 py-6 md:px-8 lg:px-12 lg:py-10;

  &__header {
    @apply flex flex-col items-start gap-3;
  }

  &__back {
    @apply inline-flex min-h-9 items-center gap-2 text-sm font-medium text-primary underline-offset-4
      hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring pointer-coarse:min-h-11;
  }

  &__title {
    @apply text-3xl font-extrabold tracking-tight md:text-4xl;
  }

  &__filters {
    @apply grid grid-cols-1 items-end gap-3 sm:grid-cols-2 md:grid-cols-3;
  }

  &__field {
    @apply flex flex-col items-start gap-2;
  }

  &__notice {
    @apply flex flex-col items-start gap-2 text-sm text-muted-foreground;
  }

  &__count {
    @apply text-sm text-muted-foreground;
  }

  &__results {
    @apply flex flex-col gap-3;

    &--verifying {
      @apply invisible;
    }
  }

  &__list {
    @apply flex flex-col gap-3;
  }

  &__action {
    @apply self-start aria-disabled:opacity-50;
  }
}
</style>
