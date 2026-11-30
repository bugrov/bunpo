import { expect, test } from '@playwright/test';
import { grammarFavoriteSchema } from '../../shared/schemas/grammar';
import type { GrammarSummary, GrammarTheory, ProgressDto } from '../../shared/types';
import { grammarCatalog } from './helpers/grammar';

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

    return route.fulfill({ json: grammarCatalog([]) });
  });
  await page.goto('/grammar');

  await expect(page).toHaveURL(/\/login$/, { timeout: 15_000 });
  expect(catalogRequested).toBe(false);
});

test('каталог показывает прогресс и темы в порядке сервера и открывает урок', async ({ page }) => {
  const loaded = Promise.withResolvers<undefined>();
  let currentProgress = progress;
  await page.route('**/api/_auth/session', (route) => route.fulfill({ json: session }));
  await page.route('**/api/grammar', async (route) => {
    await loaded.promise;
    await route.fulfill({ json: grammarCatalog([due, fresh, learned, started], currentProgress.topics) });
  });
  await page.route('**/api/progress', (route) => route.fulfill({ json: currentProgress }));
  await page.route('**/api/grammar/n4-due', (route) => route.fulfill({ json: theory }));
  await page.goto('/grammar');

  try {
    await expect(page.getByRole('heading', { level: 1, name: 'Теория' })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('Загружаем темы…')).toBeVisible();
  } finally {
    loaded.resolve(undefined);
  }
  const catalog = page.getByRole('region', { name: 'Темы грамматики' });
  await expect(catalog.getByRole('link')).toHaveText([/К повторению/, /Новая тема/, /Пройденная тема/, /Начатая тема/]);

  await expect(catalog.getByRole('link', { name: /Новая тема/ }).getByText('Не изучено', { exact: true })).toBeVisible();
  await expect(catalog.getByRole('link', { name: /Начатая тема/ }).getByText('В процессе', { exact: true })).toBeVisible();
  await expect(catalog.getByRole('link', { name: /Пройденная тема/ }).getByText('Повторить', { exact: true })).toHaveCount(0);
  const dueCard = catalog.getByRole('link', { name: /К повторению/ });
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
  await expect(catalog.getByRole('link', { name: /Начатая тема/ }).getByText('Изучено', { exact: true })).toBeVisible();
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
    : route.fulfill({ json: failed === 'progress' ? grammarCatalog([fresh], null) : grammarCatalog([]) }));
  await page.goto('/grammar');

  const retry = page.getByRole('button', { name: 'Повторить загрузку' });
  await expect(page.getByRole('alert')).toContainText('Не удалось загрузить');
  failed = 'progress';
  await retry.click();
  await expect(page.getByRole('alert')).toContainText('Прогресс недоступен');
  const catalog = page.getByRole('region', { name: 'Темы грамматики' });
  await expect(catalog.getByRole('link', { name: /Новая тема/ })).toBeVisible();
  await expect(catalog.getByText('Не изучено', { exact: true })).toHaveCount(0);
  failed = null;
  await retry.click();
  await expect(page.getByText('Тем пока нет.')).toBeVisible();
});

test('каталог комбинирует фильтры, дозагружает темы по порядку и восстанавливается после сбоя', async ({ page, isMobile }) => {
  if (isMobile) {
    await page.setViewportSize({ width: 320, height: 720 });
  }
  const topics = Array.from({ length: 23 }, (_, index) => {
    const level = index % 2 === 0 ? 'n5' : 'n4';

    return topic(`${level}-topic-${String(23 - index)}`, `Тема ${String(index + 1)}`, level);
  });
  const studied = topics.filter((_, index) => index % 3 === 0);
  const n5 = topics.filter(({ level }) => level === 'n5');
  const startedN5 = studied.filter(({ level }) => level === 'n5');
  const firstId = 'n5-topic-23';
  const favorites = new Set([firstId, 'n4-topic-20']);
  let unavailable = false;
  await page.route('**/api/_auth/session', (route) => route.fulfill({ json: session }));
  await page.route(/\/api\/grammar(?:\?.*)?$/, (route) => {
    const query = new URL(route.request().url()).searchParams;
    const level = query.get('level');
    const status = query.get('studyStatus');
    const onlyFavorites = query.get('favoritesOnly') === 'true';
    const after = topics.findIndex(({ id }) => id === query.get('after'));
    const matched = topics.filter((entry) => (!level || entry.level === level)
      && (unavailable || !status || (status === 'started' && studied.includes(entry)))
      && (unavailable || !onlyFavorites || favorites.has(entry.id)));
    const remaining = matched.filter((entry) => topics.indexOf(entry) > after);
    const items = remaining.slice(0, 20).map((entry) => ({
      topic: entry,
      progress: !unavailable && studied.includes(entry) ? inProgress : null,
      favorite: unavailable ? null : favorites.has(entry.id),
    }));
    const hasMore = remaining.length > 20;

    return route.fulfill({ json: {
      items, total: matched.length, hasMore, nextCursor: hasMore ? items.at(-1)?.topic.id : null,
      availability: { progress: !unavailable, favorites: !unavailable },
    } });
  });
  await page.route(`**/api/grammar/${firstId}/favorite`, (route) => {
    const { favorite } = grammarFavoriteSchema.parse(route.request().postDataJSON());
    if (favorite) {
      favorites.add(firstId);
    } else {
      favorites.delete(firstId);
    }

    return route.fulfill({ json: { favorite } });
  });
  await page.goto('/grammar');

  const results = page.getByRole('region', { name: 'Темы грамматики' });
  const links = results.getByRole('link');
  const expectOrder = (entries: GrammarSummary[]) => expect.poll(() => links.evaluateAll((elements) => elements.map((element) => element.getAttribute('href'))))
    .toEqual(entries.map(({ id }) => `/lesson/${id}`));
  const more = page.getByRole('button', { name: 'Показать ещё' });
  await expect(more).toBeVisible({ timeout: 15_000 });
  await expectOrder(topics.slice(0, 20));
  await more.focus();
  await page.keyboard.press('Enter');
  await expectOrder(topics);
  await expect(links.nth(20)).toBeFocused();
  await expect(more).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  const level = page.getByRole('combobox', { name: 'Уровень JLPT' });
  const status = page.getByRole('combobox', { name: 'Статус изучения' });
  const onlyFavorites = page.getByRole('button', { name: 'Только избранное' });
  await level.selectOption('n5');
  await expectOrder(n5);
  await status.selectOption('started');
  await expectOrder(startedN5);
  await onlyFavorites.click();
  await expectOrder(startedN5.slice(0, 1));

  unavailable = true;
  await page.evaluate(() => { window.dispatchEvent(new Event('focus')); });
  await expect(page.getByRole('alert')).toContainText('Прогресс недоступен');
  await expect(page.getByRole('alert')).toContainText('Избранное недоступно');
  await expect(status).toBeDisabled();
  await expect(onlyFavorites).toBeDisabled();
  await expect(results.getByText('Не изучено', { exact: true })).toHaveCount(0);
  await expect(results.getByRole('button', { name: 'Избранное недоступно' })).toHaveCount(n5.length);
  await expectOrder(n5);

  unavailable = false;
  await page.getByRole('button', { name: 'Повторить загрузку' }).click();
  await expectOrder(startedN5.slice(0, 1));
  await expect(status).toHaveValue('started');
  await expect(onlyFavorites).toHaveAttribute('aria-pressed', 'true');
  const selectedStar = results.getByRole('button', { name: 'Избранное', exact: true });
  await selectedStar.focus();
  await page.keyboard.press('Enter');
  await expect(results.getByText('По выбранным фильтрам тем нет.')).toBeVisible();
  await expect(results).toBeFocused();
  await onlyFavorites.click();
  await expectOrder(startedN5);
  const star = results.getByRole('listitem').first().getByRole('button', { name: 'Избранное', exact: true });
  if (isMobile) {
    const area = await star.boundingBox();
    expect(area?.width).toBeGreaterThanOrEqual(44);
    expect(area?.height).toBeGreaterThanOrEqual(44);
  }
  await star.focus();
  await page.keyboard.press('Enter');
  await expect(star).toHaveAttribute('aria-pressed', 'true');
  await expect(star).toBeFocused();
});
