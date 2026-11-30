import { expect, test } from '@playwright/test';
import type { GrammarSummary, GrammarTheory, ProgressDto } from '../../shared/types';
import { grammarCatalog } from './helpers/grammar';

const session = { user: { id: 'test-user', displayName: 'Ученик' } };
const empty: ProgressDto = { counts: { learned: 0, due: 0, inProgress: 0 }, topics: {}, dueTopics: [], nextReview: null };
const first: GrammarSummary = {
  id: 'n5-zeta', title: 'Первая тема', summary: 'Описание первой темы', level: 'n5', register: 'neutral', status: 'reviewed',
};
const second: GrammarSummary = { ...first, id: 'n5-alpha', title: 'Вторая тема', summary: 'Описание второй темы' };
const time = '2026-11-23T12:00:00.000Z';
const status = { generation: 0, theoryCompletedAt: time, passedAt: time, dueAt: time, due: true };
const progress: ProgressDto = {
  nextReview: null,
  counts: { learned: 12, due: 2, inProgress: 3 },
  topics: { [first.id]: status, [second.id]: status },
  dueTopics: [
    { topic: first, generation: 0, reviewRevision: 1, dueAt: time },
    { topic: second, generation: 0, reviewRevision: 1, dueAt: time },
  ],
};

test('«Сегодня» показывает счётчики и серверную очередь, обновляет прогресс после урока', async ({ page }) => {
  const loaded = Promise.withResolvers<undefined>();
  let requests = 0;
  let catalogRequests = 0;
  let current = progress;
  const theory: GrammarTheory = {
    ...first, tags: [], formation: [], explanation: 'Объяснение правила', examples: [], dialogues: [], pitfalls: [], related: [], prerequisites: [],
  };
  await page.route('**/api/_auth/session', (route) => route.fulfill({ json: session }));
  await page.route('**/api/grammar', (route) => {
    catalogRequests += 1;

    return route.fulfill({ json: grammarCatalog([first, second], current.topics) });
  });
  await page.route('**/api/grammar/n5-zeta', (route) => route.fulfill({ json: theory }));
  await page.route('**/api/progress', async (route) => {
    requests += 1;
    await loaded.promise;
    await route.fulfill({ json: current });
  });
  await page.goto('/today');

  const stats = page.getByRole('list', { name: 'Прогресс' });
  const fitsViewport = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  try {
    await expect(page.getByText('Загружаем прогресс…')).toBeVisible();
    await expect(stats).toHaveCount(0);
    await expect.poll(() => requests).toBe(1);
    await page.evaluate(() => {
      window.dispatchEvent(new Event('focus'));
      window.dispatchEvent(new Event('focus'));
    });
  } finally {
    loaded.resolve(undefined);
  }

  await expect(page.getByRole('heading', { name: 'おかえりなさい！' })).toBeVisible();
  await expect(page.getByText('С возвращением! Продолжим изучать японский?')).toBeVisible();
  await expect(stats.getByRole('listitem')).toHaveText([/Изучено\s*12/, /Повторить\s*2/, /В процессе\s*3/]);
  expect(requests).toBe(1);
  expect(catalogRequests).toBe(0);
  await expect(page.getByRole('link', { name: 'Изучать темы' })).toHaveAttribute('href', '/grammar');
  await expect(page.getByRole('link', { name: 'Начать повторение' })).toHaveAttribute('href', '/review');

  const queue = page.getByRole('region', { name: 'Повторить сейчас' });
  const cards = queue.getByRole('link');
  await expect(cards).toHaveText([/Первая тема/, /Вторая тема/]);
  await expect(cards.first().getByText('Изучено', { exact: true })).toBeVisible();
  await expect(cards.first().getByText('Повторить', { exact: true })).toBeVisible();
  expect(await fitsViewport()).toBe(true);
  if ((page.viewportSize()?.width ?? 0) > 1024) {
    await page.setViewportSize({ width: 768, height: 1024 });
    expect(await fitsViewport()).toBe(true);
  }
  await cards.first().click();
  await expect(page.getByRole('heading', { name: first.title })).toBeVisible();
  expect(await fitsViewport()).toBe(true);

  current = {
    counts: { learned: 13, due: 1, inProgress: 2 },
    topics: { [first.id]: { ...status, due: false }, [second.id]: status },
    dueTopics: [{ topic: second, generation: 0, reviewRevision: 1, dueAt: time }],
    nextReview: null,
  };
  await page.getByRole('link', { name: 'Все темы' }).click();
  await expect(page).toHaveURL(/\/grammar$/);
  expect(await fitsViewport()).toBe(true);
  await page.getByRole('link', { name: 'Сегодня' }).click();
  await expect(page).toHaveURL(/\/today$/);
  await expect(stats.getByRole('listitem')).toHaveText([/Изучено\s*13/, /Повторить\s*1/, /В процессе\s*2/]);
  await expect(cards).toHaveText([/Вторая тема/]);
});

test('«Сегодня» повторяет запрос после ошибки и показывает пустой прогресс', async ({ page }) => {
  let failed = true;
  await page.route('**/api/_auth/session', (route) => route.fulfill({ json: session }));
  await page.route('**/api/progress', (route) => failed ? route.fulfill({ status: 503 }) : route.fulfill({ json: empty }));
  await page.goto('/today');

  const stats = page.getByRole('list', { name: 'Прогресс' });
  await expect(page.getByRole('alert')).toHaveText('Не удалось загрузить прогресс.');
  await expect(stats).toHaveCount(0);
  failed = false;
  await page.getByRole('button', { name: 'Повторить загрузку' }).click();
  await expect(stats.getByRole('listitem')).toHaveText([/Изучено\s*0/, /Повторить\s*0/, /В процессе\s*0/]);
  await expect(page.getByText('Пока нет тем, которые пора повторить.', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Начать повторение' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Изучать темы' })).toHaveAttribute('href', '/grammar');
});

test('кнопка выхода на «Сегодня» очищает сессию и переводит на вход', async ({ page }) => {
  let loggedIn = true;
  await page.route('**/api/_auth/session', (route) => {
    if (route.request().method() === 'DELETE') {
      loggedIn = false;

      return route.fulfill({ json: {} });
    }

    return route.fulfill({ json: loggedIn ? session : {} });
  });
  await page.route('**/api/progress', (route) => route.fulfill({ json: empty }));
  await page.goto('/today');

  await page.getByRole('button', { name: 'Выйти' }).press('Enter');
  await expect(page).toHaveURL(/\/login$/);
  expect(loggedIn).toBe(false);
  await page.goto('/today');
  await expect(page).toHaveURL(/\/login$/);
});
