import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { attemptAnswerSchema, attemptStartSchema } from '../../shared/schemas/progress';
import type { AttemptSubmission, AttemptTurnDto, GrammarSummary, GrammarTheory, LessonGrade, ProgressDto } from '../../shared/types';

const dueAt = '2026-11-23T12:00:00.000Z';
const appointment = (id: string, title: string) => ({
  topic: { id, title, level: 'n5', summary: 'Описание', register: 'neutral', status: 'reviewed' } satisfies GrammarSummary,
  generation: 2,
  reviewRevision: 4,
  dueAt,
});
const first = appointment('n5-zeta', 'Первая тема');
const second = appointment('n5-alpha', 'Вторая тема');
const third = appointment('n5-beta', 'Третья тема');
const added = appointment('n5-added', 'Новое назначение');
const snapshot = (dueTopics: ProgressDto['dueTopics']): ProgressDto => ({
  counts: { learned: dueTopics.length, inProgress: 0, due: dueTopics.length },
  topics: Object.fromEntries(dueTopics.map(({ topic, generation }) => [
    topic.id,
    { generation, theoryCompletedAt: dueAt, passedAt: dueAt, dueAt, due: true },
  ])),
  dueTopics,
  nextReview: null,
});
const rule: GrammarTheory = {
  ...second.topic, tags: [], formation: [], explanation: 'Правило для повторения', examples: [], dialogues: [],
  pitfalls: [], related: [], prerequisites: [],
};
const turn = (id: string, step = 4, solved = 4): AttemptTurnDto => ({
  attemptId: id, step, solved, total: 5,
  exercise: { type: 'choice', prompt: 'Проверьте формулировку', options: ['Да', 'Нет'] },
});
const feedback = (correct: boolean) => ({ correct, correctAnswer: 'Да', correctOptionIndex: 0 });
const finished = (grade: LessonGrade, mistakes = 0) => ({
  feedback: feedback(true), next: null, dueAt,
  result: { total: 5, firstTryCorrect: 5 - mistakes, mistakes, accuracy: (5 - mistakes) / 5, passed: mistakes === 0, grade },
});
const session = { user: { id: 'test-user', displayName: 'Ученик' } };
const signIn = (page: Page) => page.route('**/api/_auth/session', (route) => route.fulfill({ json: session }));
const answer = async (page: Page, value = 'Да') => {
  await page.getByRole('button', { name: value, exact: true }).click();
  await page.getByRole('button', { name: 'Проверить' }).click();
};
const nextExercise = async (page: Page) => {
  await page.getByRole('button', { name: 'Далее', exact: true }).click();
};

test('гость на /review перенаправляется на вход', async ({ page }) => {
  await page.route('**/api/_auth/session', (route) => route.fulfill({ json: {} }));
  await page.goto('/review');
  await expect(page).toHaveURL(/\/login$/);
});

test('сессия проходит зафиксированную очередь, показывает правило и все серверные оценки', async ({ page }) => {
  let current = snapshot([first, second, third]);
  let lost: AttemptSubmission | undefined;
  let ruleRequests = 0;
  const ruleLoaded = Promise.withResolvers<undefined>();
  const starts: string[] = [];
  await signIn(page);
  await page.route('**/api/progress', (route) => route.fulfill({ json: current }));
  await page.route('**/api/progress/*/attempts', (route) => {
    const id = new URL(route.request().url()).pathname.split('/').at(-2) ?? '';
    starts.push(id);
    expect(attemptStartSchema.parse(route.request().postDataJSON())).toEqual({ generation: 2, reviewRevision: 4, mode: 'review' });

    return route.fulfill({ json: id === second.topic.id ? turn(id, 3, 3) : turn(id) });
  });
  await page.route('**/api/attempts/n5-alpha/rule', async (route) => {
    ruleRequests += 1;
    expect(route.request().method()).toBe('PUT');
    expect(route.request().postDataJSON()).toEqual({});

    await ruleLoaded.promise;
    await route.fulfill({ json: { theory: rule, ruleViewed: true } });
  });
  await page.route('**/api/attempts/*/answers', (route) => {
    const id = new URL(route.request().url()).pathname.split('/').at(-2) ?? '';
    const submission = attemptAnswerSchema.parse(route.request().postDataJSON());
    if (id === first.topic.id) {
      if (!lost) {
        lost = submission;

        return route.abort();
      }
      expect(submission).toEqual(lost);
      current = snapshot([second, third, added]);

      return route.fulfill({ json: finished('good') });
    }
    if (id === second.topic.id && submission.step === 3) {
      return route.fulfill({ json: { feedback: feedback(true), next: turn(id), result: null, dueAt: null } });
    }
    if (id === third.topic.id) {
      expect(submission.step).toBe(4);
      expect(submission.answer).toEqual({ type: 'choice', index: 1 });

      return route.fulfill({ json: { ...finished('again', 2), feedback: feedback(false) } });
    }

    expect(submission.answer).toEqual({ type: 'choice', index: 1 });

    return route.fulfill({ json: { ...finished('hard', 1), feedback: feedback(false) } });
  });
  await page.goto('/today');
  await page.getByRole('link', { name: 'Начать повторение' }).click();
  await expect(page).toHaveURL(/\/review$/);
  await expect(page.getByText('Тема 1 из 3', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: first.topic.title })).toBeVisible();
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).scrollbarWidth)).toBe('none');
  const fitsViewport = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  expect(await fitsViewport()).toBe(true);
  if ((page.viewportSize()?.width ?? 0) > 1024) {
    await page.setViewportSize({ width: 768, height: 1024 });
    expect(await fitsViewport()).toBe(true);
  }
  await answer(page);
  await expect(page.getByRole('alert')).toContainText('Не удалось отправить ответ');
  await expect(page.getByRole('button', { name: 'Да', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Повторить отправку' }).click();
  await nextExercise(page);
  await expect(page.getByText('Оценка: Хорошо', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Следующая тема' }).click();

  await expect(page.getByText('Тема 2 из 3', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: second.topic.title })).toBeVisible();
  await page.getByRole('button', { name: 'Да', exact: true }).click();
  try {
    await page.getByRole('button', { name: 'Показать правило' }).click();
    await expect(page.getByRole('button', { name: 'Проверить' })).toBeDisabled();
  } finally {
    ruleLoaded.resolve(undefined);
  }
  await expect(page.getByText('Правило для повторения', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Да', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Скрыть правило' }).click();
  await page.getByRole('button', { name: 'Проверить' }).click();
  await expect(page.getByRole('main').getByRole('status')).toHaveText('Верно!');
  await page.getByRole('button', { name: 'Показать правило' }).click();
  await expect(page.getByRole('main').getByRole('status')).toHaveText('Верно!');
  expect(ruleRequests).toBe(1);
  await nextExercise(page);
  await answer(page, 'Нет');
  await nextExercise(page);
  await expect(page.getByText('Оценка: Сложно', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Следующая тема' }).click();

  await expect(page.getByText('Тема 3 из 3', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: third.topic.title })).toBeVisible();
  await answer(page, 'Нет');
  await expect(page.getByRole('main').getByRole('status')).toContainText('Неверно');
  await expect(page.getByRole('progressbar')).toHaveAttribute('value', '5');
  await nextExercise(page);
  await expect(page.getByText('Оценка: Повторить', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'К итогам' }).click();

  await expect(page.getByRole('heading', { name: 'Итог повторений' })).toBeVisible();
  await expect(page.getByText('Повторено тем: 3')).toBeVisible();
  await expect(page.getByRole('list', { name: 'Результаты по темам' }).getByRole('listitem')).toHaveText([
    /Первая тема.*Хорошо/, /Вторая тема.*Сложно/, /Третья тема.*Повторить/,
  ]);
  expect(starts).toEqual([first.topic.id, second.topic.id, third.topic.id]);
});

test('при 409 пропускает новую ревизию и восстанавливает активный шаг той же ревизии', async ({ page }) => {
  let current = snapshot([first, second]);
  let secondStarts = 0;
  let refreshes = 0;
  await signIn(page);
  await page.route('**/api/progress', (route) => {
    refreshes += 1;

    return route.fulfill({ json: current });
  });
  await page.route('**/api/progress/n5-zeta/attempts', (route) => {
    current = snapshot([{ ...first, reviewRevision: 5 }, second, added]);

    return route.fulfill({ status: 409, json: { code: 'state-changed' } });
  });
  await page.route('**/api/progress/n5-alpha/attempts', (route) => {
    secondStarts += 1;
    expect(attemptStartSchema.parse(route.request().postDataJSON())).toMatchObject({ reviewRevision: 4, mode: 'review' });

    return route.fulfill({ json: turn(second.topic.id, secondStarts === 1 ? 3 : 4, secondStarts === 1 ? 3 : 4) });
  });
  await page.route('**/api/attempts/n5-alpha/answers', (route) => {
    const { step } = attemptAnswerSchema.parse(route.request().postDataJSON());

    return step === 3 ? route.fulfill({ status: 409, json: { code: 'step-changed' } }) : route.fulfill({ json: finished('good') });
  });
  await page.goto('/review');
  await expect(page.getByText('Тема 2 из 2', { exact: true })).toBeVisible();
  await answer(page);
  await page.getByRole('button', { name: 'Восстановить попытку' }).click();
  await expect(page.getByRole('progressbar')).toHaveAttribute('value', '4');
  await expect(page.getByRole('button', { name: 'Да', exact: true })).toHaveAttribute('aria-pressed', 'false');
  await answer(page);
  await nextExercise(page);
  await page.getByRole('button', { name: 'К итогам' }).click();
  await expect(page.getByText('Повторено тем: 1')).toBeVisible();
  await expect(page.getByText('Пропущено тем: 1')).toBeVisible();
  expect(refreshes).toBe(3);
});

test('выход сохраняет завершённую тему и следующая сессия начинается с оставшейся', async ({ page }) => {
  const starts: string[] = [];
  let current = snapshot([first, second]);
  await signIn(page);
  await page.route('**/api/progress', (route) => route.fulfill({ json: current }));
  await page.route('**/api/progress/*/attempts', (route) => {
    const id = new URL(route.request().url()).pathname.split('/').at(-2) ?? '';
    starts.push(id);

    return route.fulfill({ json: turn(id) });
  });
  await page.route('**/api/attempts/n5-zeta/answers', (route) => {
    current = snapshot([second]);

    return route.fulfill({ json: finished('good') });
  });
  await page.goto('/review');
  await answer(page);
  await nextExercise(page);
  await page.getByRole('button', { name: 'Следующая тема' }).click();
  await expect(page.getByText('Тема 2 из 2', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Сегодня', exact: true }).click();
  await expect(page).toHaveURL(/\/today$/);
  await page.getByRole('link', { name: 'Начать повторение' }).click();
  await expect(page.getByText('Тема 1 из 1', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: second.topic.title })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Да', exact: true })).toBeVisible();
  expect(starts).toEqual([first.topic.id, second.topic.id, second.topic.id]);
});

test('очередь можно загрузить повторно, пустой список не создаёт попытку', async ({ page }) => {
  let failed = true;
  let attempts = 0;
  await signIn(page);
  await page.route('**/api/progress', (route) => failed ? route.fulfill({ status: 503 }) : route.fulfill({ json: snapshot([]) }));
  await page.route('**/api/progress/*/attempts', (route) => {
    attempts += 1;

    return route.abort();
  });
  await page.goto('/review');
  await expect(page.getByRole('alert')).toHaveText('Не удалось загрузить очередь повторений.');
  failed = false;
  await page.getByRole('button', { name: 'Повторить загрузку' }).click();
  await expect(page.getByText('На сегодня повторений нет.', { exact: true })).toBeVisible();
  expect(attempts).toBe(0);
});
