import { expect, test } from '@playwright/test';
import type { GrammarSummary, GrammarTheory, ProgressDto } from '../../shared/types';

const topic = (id: string, title: string, level: GrammarSummary['level'] = 'n5'): GrammarSummary => ({
  id, title, level, summary: 'Описание темы', register: 'neutral', status: 'reviewed',
});
const due = topic('n4-due', 'К повторению', 'n4');
const fresh = topic('n5-fresh', 'Новая тема');
const started = topic('n5-started', 'Начатая тема');
const learned = topic('n4-learned', 'Пройденная тема', 'n4');
const date = '2026-11-23T12:00:00.000Z';
const inProgress = { generation: 0, theoryCompletedAt: date, passedAt: null, dueAt: null, due: false };
const progress: ProgressDto = {
  counts: { learned: 2, inProgress: 1, due: 1 },
  topics: {
    [started.id]: inProgress,
    [learned.id]: { ...inProgress, passedAt: date },
    [due.id]: { ...inProgress, passedAt: date, dueAt: date, due: true },
  },
  dueTopics: [{ topic: due, generation: 0, reviewRevision: 1, dueAt: date }],
  nextReview: null,
};
const theory: GrammarTheory = {
  ...due, tags: [], formation: [], explanation: 'Правило', examples: [], dialogues: [], pitfalls: [], related: [], prerequisites: [],
};
const session = { user: { id: 'test-user', displayName: 'Ученик' } };

test('гость не открывает защищённый каталог', async ({ page }) => {
  let catalogRequested = false;
  await page.route('**/api/_auth/session', (route) => route.fulfill({ json: {} }));
  await page.route('**/api/grammar', (route) => {
    catalogRequested = true;

    return route.fulfill({ json: [] });
  });
  await page.goto('/grammar');

  await expect(page).toHaveURL(/\/login$/);
  expect(catalogRequested).toBe(false);
});

test('каталог загружает прогресс, группирует темы и открывает урок', async ({ page }) => {
  const loaded = Promise.withResolvers<undefined>();
  let currentProgress = progress;
  await page.route('**/api/_auth/session', (route) => route.fulfill({ json: session }));
  await page.route('**/api/grammar', (route) => route.fulfill({ json: [due, fresh, learned, started] }));
  await page.route('**/api/progress', async (route) => {
    await loaded.promise;
    await route.fulfill({ json: currentProgress });
  });
  await page.route('**/api/grammar/n4-due', (route) => route.fulfill({ json: theory }));
  await page.goto('/grammar');

  try {
    await expect(page.getByRole('heading', { level: 1, name: 'Теория' })).toBeVisible();
    await expect(page.getByText('Загружаем темы…')).toBeVisible();
  } finally {
    loaded.resolve(undefined);
  }
  const n5 = page.getByRole('region', { name: 'N5' });
  const n4 = page.getByRole('region', { name: 'N4' });
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(['N5', 'N4']);
  await expect(n5.getByRole('link')).toHaveCount(2);
  await expect(n4.getByRole('link')).toHaveCount(2);

  await expect(n5.getByRole('link', { name: /Новая тема/ }).getByText('Не изучено', { exact: true })).toBeVisible();
  await expect(n5.getByRole('link', { name: /Начатая тема/ }).getByText('В процессе', { exact: true })).toBeVisible();
  await expect(n5.getByText('Изучено', { exact: true })).toHaveCount(0);
  await expect(n4.getByRole('link', { name: /Пройденная тема/ }).getByText('Повторить', { exact: true })).toHaveCount(0);
  const dueCard = n4.getByRole('link', { name: /К повторению/ });
  await expect(dueCard.getByText('Изучено', { exact: true })).toBeVisible();
  await expect(dueCard.getByText('Повторить', { exact: true })).toBeVisible();
  await expect(dueCard.locator('svg[aria-hidden="true"]')).toHaveCount(2);

  currentProgress = {
    ...progress,
    counts: { learned: 3, inProgress: 0, due: 1 },
    topics: { ...progress.topics, [started.id]: { ...inProgress, passedAt: date } },
  };
  await page.evaluate(() => {
    window.dispatchEvent(new Event('focus'));
  });
  await expect(n5.getByRole('link', { name: /Начатая тема/ }).getByText('Изучено', { exact: true })).toBeVisible();
  await dueCard.click();
  await expect(page).toHaveURL(/\/lesson\/n4-due$/);
  await expect(page.getByRole('heading', { level: 1, name: 'К повторению' })).toBeVisible();

  currentProgress = {
    counts: { learned: 3, inProgress: 0, due: 0 },
    topics: { ...currentProgress.topics, [due.id]: { ...inProgress, passedAt: date } },
    dueTopics: [],
    nextReview: null,
  };
  await page.getByRole('link', { name: 'Все темы' }).click();
  await expect(page).toHaveURL(/\/grammar$/);
  await expect(dueCard.getByText('Изучено', { exact: true })).toBeVisible();
  await expect(dueCard.getByText('Повторить', { exact: true })).toHaveCount(0);
});

test('ошибки каталога и прогресса можно повторить до пустого состояния', async ({ page }) => {
  let failed: 'grammar' | 'progress' | null = 'grammar';
  await page.route('**/api/_auth/session', (route) => route.fulfill({ json: session }));
  await page.route('**/api/grammar', (route) => failed === 'grammar'
    ? route.fulfill({ status: 503 })
    : route.fulfill({ json: failed === 'progress' ? [fresh] : [] }));
  await page.route('**/api/progress', (route) => failed === 'progress'
    ? route.fulfill({ status: 503 })
    : route.fulfill({ json: { topics: {}, counts: { learned: 0, inProgress: 0, due: 0 }, dueTopics: [], nextReview: null } }));
  await page.goto('/grammar');

  const retry = page.getByRole('button', { name: 'Повторить загрузку' });
  await expect(page.getByRole('alert')).toContainText('Не удалось загрузить');
  failed = 'progress';
  const progressFailure = page.waitForResponse((response) => response.url().endsWith('/api/progress') && response.status() === 503);
  await retry.click();
  await progressFailure;
  await expect(page.getByRole('alert')).toContainText('Не удалось загрузить');
  await expect(page.getByText('Не изучено', { exact: true })).toHaveCount(0);
  failed = null;
  await retry.click();
  await expect(page.getByText('Тем пока нет.')).toBeVisible();
});
