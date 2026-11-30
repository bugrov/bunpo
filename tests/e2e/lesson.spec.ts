import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { grammarFavoriteSchema } from '../../shared/schemas/grammar';
import { attemptAnswerSchema, attemptStartSchema } from '../../shared/schemas/progress';
import { parseGrammarYaml } from '../../shared/utils/grammarYaml';
import type { AttemptSubmission, AttemptTurnDto, GrammarSummary, GrammarTheory, ProgressDto } from '../../shared/types';
import { grammarCatalog } from './helpers/grammar';

const { exercises: _exercises, ...grammar } = parseGrammarYaml(
  readFileSync(new URL('../../content/grammar/n5/n5-wa-desu.yaml', import.meta.url), 'utf8'),
);
const point: GrammarTheory = {
  ...grammar,
  title: '{学生|がくせい}です',
};
const topic: GrammarSummary = {
  id: point.id,
  title: point.title,
  summary: point.summary,
  level: point.level,
  register: point.register,
  status: point.status,
};

// Подменяем ответы для сценария UI. Защита страниц и API проверяется отдельно через настоящий сервер.
test.beforeEach(async ({ page }) => {
  await page.route('**/api/_auth/session', (route) => route.fulfill({
    json: { user: { id: 'test-user', displayName: 'Ученик' } },
  }));
  await page.route('**/api/grammar/n5-wa-desu/favorite', (route) => route.fulfill({ json: { favorite: false } }));
});

test('закладка в шапке помещается на узком экране и обновляется между уроком и каталогом', async ({ page, isMobile }) => {
  if (isMobile) {
    await page.setViewportSize({ width: 320, height: 720 });
  }
  let favorite = false;
  await page.route('**/api/grammar/n5-wa-desu/favorite', (route) => {
    if (route.request().method() === 'PUT') {
      ({ favorite } = grammarFavoriteSchema.parse(route.request().postDataJSON()));
    }

    return route.fulfill({ json: { favorite } });
  });
  await page.route('**/api/grammar/n5-wa-desu', (route) => route.fulfill({ json: point }));
  await page.route('**/api/grammar', (route) => {
    const catalog = grammarCatalog([topic]);

    return route.fulfill({ json: { ...catalog, items: catalog.items.map((item) => ({ ...item, favorite })) } });
  });
  await page.route('**/api/progress', (route) => route.fulfill({
    json: { topics: {}, counts: { learned: 0, inProgress: 0, due: 0 }, dueTopics: [], nextReview: null },
  }));
  await page.goto('/lesson/n5-wa-desu');

  await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 15_000 });
  const header = page.locator('main > header');
  const star = header.getByRole('button', { name: 'Избранное' });
  await expect(star).toHaveAttribute('aria-pressed', 'false');
  await expect(header.getByRole('button', { name: /Фуригана/ })).toBeVisible();
  expect(await header.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  if (isMobile) {
    const area = await star.boundingBox();
    expect(area?.width).toBeGreaterThanOrEqual(44);
    expect(area?.height).toBeGreaterThanOrEqual(44);
  }

  await star.focus();
  await page.keyboard.press('Enter');
  await expect(star).toHaveAttribute('aria-pressed', 'true');
  await expect(star).toBeFocused();
  await header.getByRole('link', { name: 'Все темы' }).click();
  const catalog = page.getByRole('region', { name: 'Темы грамматики' });
  await expect(catalog.getByRole('button', { name: 'Избранное' })).toHaveAttribute('aria-pressed', 'true');
  await catalog.getByRole('link').click();
  await expect(star).toHaveAttribute('aria-pressed', 'true');
  await star.click();
  await expect(star).toHaveAttribute('aria-pressed', 'false');
});

test('словарные подсказки в упражнении помещаются на узком экране', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  const time = '2026-11-23T12:00:00.000Z';
  const progress: ProgressDto = {
    counts: { learned: 0, inProgress: 1, due: 0 },
    topics: { [point.id]: { generation: 0, theoryCompletedAt: time, passedAt: null, dueAt: null, due: false } },
    dueTopics: [],
    nextReview: null,
  };
  const task = 'Говорите, пожалуйста, чуть медленнее.';
  const longWord = 'コミュニケーション'.repeat(8);
  const turn: AttemptTurnDto = {
    attemptId: 'lesson', step: 0, total: 5, solved: 0,
    exercise: { type: 'translate', prompt: `${task} Слова: 話す（はなす） — говорить; ゆっくり — медленно; ${longWord} — общение` },
  };
  await page.route('**/api/grammar/n5-wa-desu', (route) => route.fulfill({ json: point }));
  await page.route('**/api/progress', (route) => route.fulfill({ json: progress }));
  await page.route('**/api/progress/n5-wa-desu/attempts', (route) => route.fulfill({ status: 201, json: turn }));
  await page.goto('/lesson/n5-wa-desu');
  await page.getByRole('button', { name: 'Начать практику' }).click();

  const exercise = page.getByRole('group', { name: 'Переведите на японский' });
  await expect(exercise.getByText(task, { exact: true })).toBeVisible();
  await expect(exercise.getByRole('listitem')).toHaveText([/говорить/, /медленно/, /общение/]);
  const reading = exercise.locator('rt');
  await expect(reading).toHaveText('はなす');
  const fitsBetweenRows = await reading.evaluate((element) => {
    const current = element.closest('li');
    const label = current?.closest('ul')?.previousElementSibling;
    const next = current?.nextElementSibling;
    const bounds = element.getBoundingClientRect();

    return Boolean(label && next && label.getBoundingClientRect().bottom <= bounds.top && bounds.bottom <= next.getBoundingClientRect().top);
  });
  expect(fitsBetweenRows).toBe(true);
  expect(await exercise.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('с экрана «Сегодня» можно открыть каталог, пройти мини-тест и вернуться к темам', async ({ page }) => {
  const time = '2026-11-23T12:00:00.000Z';
  let theoryCompleted = false;
  let learned = false;
  let manualStarts = 0;
  let lostSubmission: AttemptSubmission | undefined;
  const turn = (attemptId: string, step: number): AttemptTurnDto => ({
    attemptId, step, solved: step, total: 5,
    exercise: { type: 'choice', prompt: `Вопрос ${String(step + 1)}`, options: ['Да', 'Нет'] },
  });

  await page.route('**/api/grammar', (route) => route.fulfill({ json: grammarCatalog([topic], theoryCompleted
    ? { [point.id]: { theoryCompletedAt: time, passedAt: learned ? time : null, due: false } }
    : {}) }));
  await page.route('**/api/grammar/n5-wa-desu', (route) => route.fulfill({ json: point }));
  await page.route('**/api/progress', (route) => {
    const progress: ProgressDto = {
      topics: theoryCompleted ? { [point.id]: {
        generation: 0, theoryCompletedAt: time, passedAt: learned ? time : null, dueAt: learned ? time : null, due: false,
      } } : {},
      counts: { learned: learned ? 1 : 0, inProgress: theoryCompleted && !learned ? 1 : 0, due: 0 },
      dueTopics: [],
      nextReview: null,
    };

    return route.fulfill({ json: progress });
  });
  await page.route('**/api/progress/n5-wa-desu/theory', (route) => {
    expect(route.request().method()).toBe('PUT');
    theoryCompleted = true;

    return route.fulfill({ json: { generation: 0, theoryCompletedAt: time, passedAt: null, dueAt: null, due: false } });
  });
  await page.route('**/api/progress/n5-wa-desu/attempts', (route) => {
    const { mode } = attemptStartSchema.parse(route.request().postDataJSON());
    expect(theoryCompleted).toBe(true);
    expect(mode).toBe(learned ? 'manual' : 'lesson');
    if (mode === 'manual') {
      manualStarts += 1;
    }

    return route.fulfill({ status: 201, json: turn(mode, 0) });
  });
  await page.route('**/api/attempts/lesson/answers', (route) => {
    const submission = attemptAnswerSchema.parse(route.request().postDataJSON());
    const { answer, step } = submission;
    expect(answer).toEqual({ type: 'choice', index: 0 });
    if (step === 0) {
      if (!lostSubmission) {
        lostSubmission = submission;

        return route.abort();
      }
      expect(submission).toEqual(lostSubmission);
    }
    learned = step === 4;

    return route.fulfill({
      json: {
        feedback: { correct: true, correctAnswer: 'Да', correctOptionIndex: 0 },
        next: learned ? null : turn('lesson', step + 1),
        result: learned ? { total: 5, firstTryCorrect: 5, mistakes: 0, accuracy: 1, passed: true, grade: 'good' } : null,
        dueAt: learned ? time : null,
      },
    });
  });

  await page.goto('/today');
  await expect(page.getByText('Пока нет тем, которые пора повторить.', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'おかえりなさい！' })).toBeVisible();
  await page.getByRole('link', { name: 'Изучать темы' }).click();
  await expect(page).toHaveURL(/\/grammar$/);
  await page.getByRole('link', { name: /学生/ }).click();
  await expect(page).toHaveURL(/\/lesson\/n5-wa-desu$/);
  await expect(page.getByRole('heading', { name: 'Объяснение' })).toBeVisible();
  const scrollbarWidth = () => page.evaluate(() => getComputedStyle(document.documentElement).scrollbarWidth);
  await expect.poll(scrollbarWidth).toBe('none');
  await page.keyboard.press('End');
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  await page.keyboard.press('Home');

  const title = page.getByRole('heading', { level: 1 });
  await expect(title.locator('rt')).toHaveText('がくせい');
  const furiganaToggle = page.getByRole('button', { name: /Фуригана/ });
  await expect(furiganaToggle).toHaveAttribute('aria-pressed', 'true');
  await furiganaToggle.press('Space');
  await expect(furiganaToggle).toHaveAttribute('aria-pressed', 'false');
  await expect(title.locator('rt')).toHaveCount(0);
  expect(theoryCompleted).toBe(false);
  await page.reload();
  await expect(furiganaToggle).toHaveAttribute('aria-pressed', 'false');
  await expect(title.locator('rt')).toHaveCount(0);

  await page.getByRole('button', { name: 'Начать практику' }).click();
  await page.getByRole('button', { name: 'Да', exact: true }).click();
  await page.getByRole('button', { name: 'Показать правило' }).click();
  await expect(page.getByRole('heading', { name: 'Объяснение' })).toBeVisible();
  await page.getByRole('button', { name: 'Скрыть правило' }).click();
  await expect(page.getByRole('button', { name: 'Да', exact: true })).toHaveAttribute('aria-pressed', 'true');

  for (let i = 0; i < 5; i += 1) {
    await page.getByRole('button', { name: 'Да', exact: true }).click();
    await page.getByRole('button', { name: 'Проверить' }).click();
    if (i === 0) {
      await expect(page.getByRole('alert')).toContainText('Не удалось отправить ответ');
      await expect(page.getByRole('button', { name: 'Да', exact: true })).toHaveAttribute('aria-pressed', 'true');
      await page.getByRole('button', { name: 'Повторить отправку' }).click();
    }
    await expect(page.getByRole('main').getByRole('status')).toHaveText('Верно!');
    await page.getByRole('button', { name: 'Далее' }).click();
  }

  await expect(page.getByRole('heading', { name: 'Тема пройдена' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'К списку тем' })).toHaveAttribute('href', '/grammar');
  await expect(page.getByText('Верно с первой попытки: 5 из 5 (100%)')).toBeVisible();
  await expect(page.getByText('Оценка: Хорошо')).toBeVisible();
  await page.getByRole('button', { name: 'Пройти ещё раз' }).click();
  await expect(page.getByRole('progressbar')).toHaveAttribute('value', '0');
  expect(manualStarts).toBe(1);
  await expect(page.getByRole('button', { name: 'Показать правило' })).toHaveAttribute('aria-expanded', 'false');
  await page.getByRole('link', { name: 'Все темы' }).click();
  await expect(page).toHaveURL(/\/grammar$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Теория' })).toBeVisible();
  await expect.poll(scrollbarWidth).toBe('thin');
  await expect(page.getByRole('link', { name: /学生/ }).getByText('Изучено', { exact: true })).toBeVisible();
});

for (const [id, status, message] of [
  ['Bad_Id', 400, 'Некорректный адрес урока.'],
  ['n5-unknown', 404, 'Тема не найдена.'],
  ['n5-broken', 500, 'Не удалось загрузить урок.'],
] as const) {
  test(`прямое открытие урока обрабатывает ошибку ${String(status)}`, async ({ page }) => {
    await page.route(`**/api/grammar/${id}`, (route) => route.fulfill({ status, json: {} }));
    await page.goto(`/lesson/${id}`);

    await expect(page.getByRole('alert')).toHaveText(message);
  });
}
