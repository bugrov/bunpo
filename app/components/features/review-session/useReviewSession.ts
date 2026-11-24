import type { AttemptStart, AttemptTurnDto, LessonResult, ProgressDto } from '#shared/types';
import { fetchErrorStatus } from '~/utils/errors';
import type { CompletedReview, ReviewAppointment } from './types';

const matchesAppointment = (left: ReviewAppointment, right: ReviewAppointment) =>
  left.topic.id === right.topic.id && left.generation === right.generation && left.reviewRevision === right.reviewRevision;

export const useReviewSession = () => {
  const controller = new AbortController();
  const { signal } = controller;
  onScopeDispose(() => {
    controller.abort();
  });

  const { data, status, refresh } = useFetch<ProgressDto>('/api/progress', {
    key: `review-queue:${useId()}`,
    lazy: true,
    retry: 0,
    dedupe: 'defer',
    getCachedData: () => undefined,
    signal,
  });
  const queue = shallowRef<readonly ReviewAppointment[]>();
  const position = ref(0);
  const turn = shallowRef<AttemptTurnDto>();
  const practiceKey = ref(0);
  const completed = shallowRef<CompletedReview[]>([]);
  const opening = ref(false);
  const attemptError = ref('');
  const current = computed(() => queue.value?.[position.value]);
  const total = computed(() => queue.value?.length ?? 0);
  const result = computed(() => {
    const last = completed.value.at(-1);

    return last?.position === position.value ? last.result : undefined;
  });
  const empty = computed(() => queue.value?.length === 0);
  const done = computed(() => total.value > 0 && position.value >= total.value);
  const error = computed(() => attemptError.value || (!queue.value && status.value === 'error' ? 'Не удалось загрузить очередь повторений.' : ''));
  const loading = computed(() => !error.value && (!queue.value || opening.value));

  const fetchAppointments = async () => {
    const progress = await $fetch<ProgressDto>('/api/progress', { retry: 0, signal });
    signal.throwIfAborted();

    return progress.dueTopics;
  };

  const openCurrent = async (recover = false) => {
    if (opening.value) {
      return;
    }

    opening.value = true;
    attemptError.value = '';
    try {
      let available = recover ? await fetchAppointments() : undefined;
      let retried: ReviewAppointment | undefined;

      while (current.value) {
        const item = current.value;
        if (available && !available.some((entry) => matchesAppointment(entry, item))) {
          turn.value = undefined;
          position.value += 1;
          continue;
        }

        try {
          const id = encodeURIComponent(item.topic.id);
          const body = { mode: 'review', generation: item.generation, reviewRevision: item.reviewRevision } satisfies AttemptStart;
          const attempt = await $fetch<AttemptTurnDto>(`/api/progress/${id}/attempts`, { method: 'POST', body, retry: 0, signal });
          signal.throwIfAborted();
          turn.value = attempt;
          practiceKey.value += 1;

          return;
        } catch (cause) {
          const code = fetchErrorStatus(cause);
          if (retried === item || (code !== 409 && code !== 404)) {
            throw cause;
          }

          // Сверяем назначения из начального снимка, включая их ревизии.
          available = await fetchAppointments();
          retried = item;
        }
      }
    } catch {
      if (!signal.aborted) {
        attemptError.value = 'Не удалось открыть тему для повторения.';
      }
    } finally {
      opening.value = false;
    }
  };

  watch([data, status], ([progress, fetchStatus]) => {
    if (!queue.value && fetchStatus === 'success' && progress) {
      queue.value = [...progress.dueTopics];
      void openCurrent();
    }
  }, { immediate: true });

  const retry = async () => {
    if (queue.value) {
      await openCurrent(Boolean(turn.value));
    } else {
      await refresh();
    }
  };

  const finishTopic = (value: LessonResult) => {
    if (current.value && turn.value) {
      completed.value = [...completed.value, { position: position.value, topic: current.value.topic, result: value }];
      turn.value = undefined;
    }
  };

  const nextTopic = async () => {
    if (!result.value) {
      return;
    }

    position.value += 1;
    await openCurrent();
  };

  return { position, total, current, turn, practiceKey, completed, result, loading, error, empty, done, retry, openCurrent, finishTopic, nextTopic };
};
