import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { attemptStartSchema, progressGenerationSchema } from '../../shared/schemas/progress';
import type { AttemptTurnDto, GrammarSummary, GrammarTheory, ProgressDto, TopicProgressDto } from '../../shared/types';
import { grammarCatalog } from './helpers/grammar';

const topic: GrammarSummary = {
  id: 'n5-test', level: 'n5', status: 'reviewed', register: 'neutral', title: 'Учебная тема', summary: 'Описание',
};
const theory: GrammarTheory = {
  ...topic, tags: [], formation: [], explanation: 'Правило', examples: [], dialogues: [], pitfalls: [], related: [], prerequisites: [],
};
const time = '2026-11-23T12:00:00.000Z';
const empty: TopicProgressDto = { generation: 0, theoryCompletedAt: null, passedAt: null, dueAt: null, due: false };
const learned: TopicProgressDto = { generation: 2, theoryCompletedAt: time, passedAt: time, dueAt: time, due: true };
const summary = (state: TopicProgressDto): ProgressDto => ({
  counts: {
    learned: state.passedAt ? 1 : 0,
    inProgress: state.theoryCompletedAt && !state.passedAt ? 1 : 0,
    due: state.due ? 1 : 0,
  },
  topics: { [topic.id]: state },
  dueTopics: state.due ? [{ topic, dueAt: time, generation: state.generation, reviewRevision: 5 }] : [],
  nextReview: null,
});
const session = { user: { id: 'test-user', displayName: 'Ученик' } };
const installLesson = async (page: Page, state: () => TopicProgressDto, lesson = theory) => {
  await page.route('**/api/_auth/session', (route) => route.fulfill({ json: session }));
  await page.route('**/api/grammar', (route) => route.fulfill({ json: grammarCatalog([topic], summary(state()).topics) }));
  await page.route('**/api/grammar/n5-test', (route) => route.fulfill({ json: lesson }));
  await page.route('**/api/progress', (route) => route.fulfill({ json: summary(state()) }));
};
const turn: AttemptTurnDto = {
  attemptId: 'saved-attempt', step: 4, solved: 4, total: 5,
  exercise: { type: 'choice', prompt: 'Выберите вариант', options: ['Да', 'Нет'] },
};
const answerResult = {
  feedback: { correct: true, correctAnswer: 'Да', correctOptionIndex: 0 }, next: null, dueAt: null,
  result: { total: 5, firstTryCorrect: 2, mistakes: 3, accuracy: 0.4, passed: false, grade: 'again' },
};

test('перепрохождение доступно только для изученной темы и сохраняет её статус после ошибок', async ({ page }) => {
  let state: TopicProgressDto = { ...empty, theoryCompletedAt: time };
  const modes: string[] = [];
  await installLesson(page, () => state);
  await page.route('**/api/progress/n5-test/attempts', (route) => {
    const { mode, generation } = attemptStartSchema.parse(route.request().postDataJSON());
    expect(generation).toBe(learned.generation);
    modes.push(mode);

    return route.fulfill({ json: turn });
  });
  await page.route('**/api/attempts/saved-attempt/answers', (route) => route.fulfill({ json: answerResult }));
  await page.goto('/lesson/n5-test');
  await expect(page.getByRole('button', { name: 'Начать практику' })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Пройти ещё раз' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Сбросить прогресс', exact: true })).toBeVisible();

  state = learned;
  await page.reload();
  await page.getByRole('button', { name: 'Пройти ещё раз' }).click();
  await page.getByRole('button', { name: 'Да', exact: true }).click();
  await page.getByRole('button', { name: 'Проверить' }).click();
  await page.getByRole('button', { name: 'Далее' }).click();
  await expect(page.getByRole('heading', { name: 'Перепрохождение завершено' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Пройти ещё раз' })).toBeEnabled();
  expect(modes).toEqual(['manual']);
  await page.getByRole('link', { name: 'К списку тем' }).click();
  const card = page.getByRole('link', { name: /Учебная тема/ });
  await expect(card.getByText('Изучено', { exact: true })).toBeVisible();
  await expect(card.getByText('Повторить', { exact: true })).toBeVisible();
});

test('отмена оставляет прогресс, подтверждение очищает очередь и отменяет старую попытку', async ({ page }) => {
  let state = learned;
  let resets = 0;
  const requested = Promise.withResolvers<undefined>();
  const late = Promise.withResolvers<undefined>();
  const resetResponse = Promise.withResolvers<undefined>();
  await page.setViewportSize({ width: 320, height: 480 });
  await installLesson(page, () => state, { ...theory, explanation: 'Правило для практики. '.repeat(30) });
  await page.route('**/api/progress/n5-test/attempts', (route) => route.fulfill({ json: turn }));
  await page.route('**/api/attempts/saved-attempt/answers', async (route) => {
    requested.resolve(undefined);
    await late.promise;
    await route.fulfill({ json: answerResult });
  });
  await page.route('**/api/progress/n5-test', async (route) => {
    expect(route.request().method()).toBe('DELETE');
    expect(progressGenerationSchema.parse(route.request().postDataJSON()).generation).toBe(2);
    resets += 1;
    await resetResponse.promise;
    state = { ...empty, generation: 3 };

    return route.fulfill({ status: 204 });
  });
  await page.goto('/lesson/n5-test');
  const reset = page.getByRole('button', { name: 'Сбросить прогресс', exact: true }).first();
  const dialog = page.getByRole('dialog', { name: 'Сбросить прогресс темы?' });
  const cancel = dialog.getByRole('button', { name: 'Отмена' });
  const confirm = dialog.getByRole('button', { name: 'Сбросить прогресс', exact: true });
  const scroll = () => page.evaluate(() => window.scrollY);
  await reset.scrollIntoViewIfNeeded();
  const scrollBefore = await scroll();
  expect(scrollBefore).toBeGreaterThan(0);
  await reset.click();
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAccessibleDescription(/История попыток сохранится/);
  await expect(cancel).toBeFocused();
  expect(await dialog.evaluate((element) => {
    const bounds = element.getBoundingClientRect();

    return bounds.left >= 0 && bounds.right <= innerWidth && bounds.top >= 0 && bounds.bottom <= innerHeight
      && element.scrollHeight <= element.clientHeight && getComputedStyle(element).scrollbarWidth === 'none';
  })).toBe(true);
  await expect(page.locator('html')).toHaveCSS('overflow', 'hidden');
  await page.mouse.move(4, 4);
  await page.mouse.wheel(0, -300);
  expect(await scroll()).toBe(scrollBefore);
  await cancel.click();
  await expect(dialog).toBeHidden();
  await expect(reset).toBeFocused();
  expect(await scroll()).toBe(scrollBefore);

  await reset.click();
  await page.setViewportSize({ width: 320, height: 210 });
  expect(await dialog.evaluate((element) => {
    element.scrollTop = element.scrollHeight;

    return element.scrollTop > 0 && getComputedStyle(element).scrollbarWidth === 'none';
  })).toBe(true);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(reset).toBeFocused();
  await page.setViewportSize({ width: 320, height: 480 });
  expect(resets).toBe(0);

  await page.getByRole('button', { name: 'Пройти ещё раз' }).click();
  await page.getByRole('button', { name: 'Да', exact: true }).click();
  await page.getByRole('button', { name: 'Проверить' }).click();
  try {
    await requested.promise;
    await reset.click();
    await confirm.dblclick();
    await expect(dialog.getByRole('button', { name: 'Сбрасываем…' })).toBeDisabled();
    await expect(cancel).toBeDisabled();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeVisible();
    resetResponse.resolve(undefined);
    await expect(page.getByRole('button', { name: 'Начать практику' })).toBeEnabled();
    await expect(page.getByRole('button', { name: 'Начать практику' })).toBeFocused();
  } finally {
    resetResponse.resolve(undefined);
    late.resolve(undefined);
  }
  await expect(page.getByRole('progressbar')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Далее', exact: true })).toHaveCount(0);
  await expect(reset).toHaveCount(0);
  expect(resets).toBe(1);
  await page.getByRole('link', { name: 'Все темы' }).click();
  await expect(page.getByRole('link', { name: /Учебная тема/ }).getByText('Не изучено', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Сегодня', exact: true }).click();
  await expect(page.getByText('Пока нет тем, которые пора повторить.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Начать повторение' })).toHaveCount(0);
});

test('повторяет сбой с тем же поколением, а после 409 требует нового подтверждения', async ({ page }) => {
  let state = learned;
  const generations: number[] = [];
  await installLesson(page, () => state);
  await page.route('**/api/progress/n5-test', (route) => {
    const { generation } = progressGenerationSchema.parse(route.request().postDataJSON());
    generations.push(generation);
    if (generations.length === 1) {
      return route.fulfill({ status: 503 });
    }
    if (generations.length === 2) {
      state = { ...learned, generation: 3 };

      return route.fulfill({ status: 409, json: { code: 'state-changed' } });
    }
    state = { ...empty, generation: 4 };

    return route.fulfill({ status: 204 });
  });
  await page.goto('/lesson/n5-test');
  const reset = page.getByRole('button', { name: 'Сбросить прогресс', exact: true }).first();
  const dialog = page.getByRole('dialog', { name: 'Сбросить прогресс темы?' });
  const confirm = dialog.getByRole('button', { name: 'Сбросить прогресс', exact: true });
  await reset.click();
  await confirm.click();
  await expect(dialog.getByRole('alert')).toContainText('Не удалось сбросить прогресс');
  await confirm.click();
  await expect(page.getByRole('alert')).toContainText('Прогресс изменился. Подтвердите сброс ещё раз.');
  await expect(confirm).toHaveCount(0);
  await expect(reset).toBeEnabled();
  await expect(reset).toBeFocused();
  expect(generations).toEqual([2, 2]);
  await reset.click();
  await confirm.click();
  await expect(page.getByRole('button', { name: 'Начать практику' })).toBeEnabled();
  expect(generations).toEqual([2, 2, 3]);
});
