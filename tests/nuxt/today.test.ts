import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime';
import { enableAutoUnmount } from '@vue/test-utils';
import { afterEach, expect, it, vi } from 'vitest';
import TodayPage from '~/components/pages/TodayPage.vue';
import type { GrammarSummary, ProgressDto } from '#shared/types';

enableAutoUnmount(afterEach);

let progress: ProgressDto;
registerEndpoint('/api/progress', () => progress);

it('показывает просроченную тему в процессе и только ближайшее будущее повторение с местным временем', async () => {
  const topic = (id: string, title: string): GrammarSummary => ({
    id, title, level: 'n5', register: 'neutral', status: 'reviewed', summary: 'Описание',
  });
  const due = topic('n5-due', 'Назначено сейчас');
  const next = topic('n5-next', 'Следующая тема');
  const time = '2026-11-23T12:00:00.000Z';
  const future = '2026-11-23T17:05:00.000Z';
  const started = { generation: 0, theoryCompletedAt: time, passedAt: null, dueAt: time, due: true };
  progress = {
    counts: { learned: 0, inProgress: 2, due: 1 },
    topics: { [due.id]: started, [next.id]: { ...started, due: false, dueAt: future } },
    dueTopics: [{ topic: due, generation: 0, reviewRevision: 1, dueAt: time }],
    nextReview: { topic: next, dueAt: future },
  };

  const wrapper = await mountSuspended(TodayPage);
  await vi.waitFor(() => {
    expect(wrapper.get('[aria-labelledby="today-review"]').text()).toContain(due.title);
  });
  const queue = wrapper.get('[aria-labelledby="today-review"]');
  expect(queue.get('a').text()).toContain('В процессе');
  expect(queue.get('a').text()).toContain('Повторить');
  const review = wrapper.findAll('a').find((link) => link.text() === 'Начать повторение');
  expect(review?.attributes('href')).toBe('/review');

  const upcoming = wrapper.get('[aria-labelledby="today-next-review"]');
  expect(upcoming.find('a, button, [role="link"], [role="button"], [tabindex]').exists()).toBe(false);
  expect(upcoming.text()).toContain(next.title);
  expect(upcoming.text()).toContain('В процессе');
  expect(upcoming.get('time').attributes('datetime')).toBe(future);
  const localTime = new Intl.DateTimeFormat('ru-RU', { timeStyle: 'short' }).format(new Date(future));
  expect(upcoming.get('time').text()).toContain(localTime);
});

it('скрывает ближайшее повторение при отсутствии будущего назначения', async () => {
  progress = { counts: { learned: 0, inProgress: 0, due: 0 }, topics: {}, dueTopics: [], nextReview: null };
  const wrapper = await mountSuspended(TodayPage);
  await vi.waitFor(() => {
    expect(wrapper.text()).toContain('Пока нет тем, которые пора повторить.');
  });
  expect(wrapper.find('[aria-labelledby="today-next-review"]').exists()).toBe(false);
  expect(wrapper.find('a[href="/review"]').exists()).toBe(false);
});
