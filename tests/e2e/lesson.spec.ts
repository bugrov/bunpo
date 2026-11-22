import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { parseGrammarYaml } from '../../shared/utils/grammarYaml';
import type { GrammarPoint, GrammarSummary } from '../../shared/types';

const point: GrammarPoint = {
  ...parseGrammarYaml(readFileSync(new URL('../../content/grammar/n5/n5-wa-desu.yaml', import.meta.url), 'utf8')),
  title: '{学生|がくせい}です',
  exercises: Array.from({ length: 6 }, (_, index) => ({
    type: 'choice',
    prompt: `Вопрос ${String(index + 1)}`,
    options: ['Да', 'Нет'],
    answerIndex: 0,
  })),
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
});

test('с экрана «Сегодня» можно открыть урок, пройти мини-тест и вернуться к темам', async ({ page }) => {
  await page.route('**/api/grammar', (route) => route.fulfill({ json: [topic] }));
  await page.route('**/api/grammar/n5-wa-desu', (route) => route.fulfill({ json: point }));

  await page.goto('/today');
  await expect(page.getByRole('heading', { name: 'おかえりなさい！' })).toBeVisible();
  await page.getByRole('link', { name: /学生/ }).click();
  await expect(page).toHaveURL(/\/lesson\/n5-wa-desu$/);
  await expect(page.getByRole('heading', { name: 'Объяснение' })).toBeVisible();

  const title = page.getByRole('heading', { level: 1 });
  await expect(title.locator('rt')).toHaveText('がくせい');
  const furiganaToggle = page.getByRole('button', { name: /Фуригана/ });
  await expect(furiganaToggle).toHaveAttribute('aria-pressed', 'true');
  await furiganaToggle.press('Space');
  await expect(furiganaToggle).toHaveAttribute('aria-pressed', 'false');
  await expect(title.locator('rt')).toHaveCount(0);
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
    await expect(page.getByRole('main').getByRole('status')).toHaveText('Верно!');
    await page.getByRole('button', { name: 'Далее' }).click();
  }

  await expect(page.getByRole('heading', { name: 'Тема пройдена' })).toBeVisible();
  await expect(page.getByText('Верно с первой попытки: 5 из 5 (100%)')).toBeVisible();
  await page.getByRole('button', { name: 'Пройти заново' }).click();
  await expect(page.getByRole('progressbar')).toHaveAttribute('value', '0');
  await expect(page.getByRole('button', { name: 'Показать правило' })).toHaveAttribute('aria-expanded', 'false');
  await page.getByRole('link', { name: 'Все темы' }).click();
  await expect(page.getByRole('heading', { name: 'おかえりなさい！' })).toBeVisible();
});

test('кнопка выхода очищает сессию и переводит на вход', async ({ page }) => {
  let loggedIn = true;
  await page.route('**/api/_auth/session', (route) => {
    if (route.request().method() === 'DELETE') {
      loggedIn = false;

      return route.fulfill({ json: {} });
    }

    return route.fulfill({ json: loggedIn ? { user: { id: 'test-user', displayName: 'Ученик' } } : {} });
  });
  await page.route('**/api/grammar', (route) => route.fulfill({ json: [] }));
  await page.goto('/today');

  await page.getByRole('button', { name: 'Выйти' }).press('Enter');
  await expect(page).toHaveURL(/\/login$/);
  expect(loggedIn).toBe(false);
  await page.goto('/today');
  await expect(page).toHaveURL(/\/login$/);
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

test('экран «Сегодня» показывает пустой список тем', async ({ page }) => {
  await page.route('**/api/grammar', (route) => route.fulfill({ json: [] }));
  await page.goto('/today');

  await expect(page.getByText('Тем пока нет.')).toBeVisible();
});
