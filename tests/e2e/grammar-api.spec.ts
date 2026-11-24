import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { deleteUserByEmail, uniqueEmail } from './helpers/users';

const grammarList = '/api/grammar';
const grammarPoint = '/api/grammar/n5-wa-desu';
const unknownPoint = '/api/grammar/n5-net-takogo';
const invalidPoint = '/api/grammar/Bad_Id';

test('Vite не отдаёт исходники учебных материалов напрямую', async ({ request }) => {
  for (const path of ['grammar/n5/n5-wa-desu.yaml', 'curriculum.yaml']) {
    const file = fileURLToPath(new URL(`../../content/${path}`, import.meta.url)).replaceAll('\\', '/');
    const response = await request.get(`/_nuxt/@fs/${encodeURI(file)}`);

    expect(response.status()).toBe(403);
  }
});

test('API грамматики отклоняет гостя до выдачи данных и проверки ID', async ({ request }) => {
  const errors = [];

  for (const path of [grammarList, grammarPoint, unknownPoint, invalidPoint]) {
    const response = await request.get(path);

    expect(response.status()).toBe(401);
    expect(response.headers()['cache-control']).toContain('no-store');
    const body = (await response.json()) as { message?: string; statusMessage?: string; stack?: unknown; data?: unknown };

    expect(body).not.toHaveProperty('data');
    expect(body).not.toHaveProperty('stack');
    errors.push(body.message ?? body.statusMessage);
  }

  expect(new Set(errors).size).toBe(1);
});

test('с действующей сессией API возвращает грамматику без общего кэша', { tag: '@db' }, async ({ request, playwright, baseURL }) => {
  const email = uniqueEmail();
  const guest = await playwright.request.newContext({ baseURL });

  try {
    const registration = await request.post('/api/auth/register', {
      data: { email, password: 'correct-horse-battery', displayName: 'Ученик' },
    });
    expect(registration.ok()).toBe(true);

    const response = await request.get(grammarList);
    expect(response.status()).toBe(200);
    expect(response.headers()['cache-control']).toBe('private, no-store');
    const list = (await response.json()) as { id: string; level: string; title: string }[];
    expect(list.length).toBeGreaterThanOrEqual(3);
    expect(list[0]).toEqual(
      expect.objectContaining({ id: expect.any(String), level: expect.any(String), title: expect.any(String) }),
    );
    expect(list[0]).not.toHaveProperty('exercises');
    const levels = list.map((item) => item.level);
    expect(levels).toEqual([...levels].sort((a, b) => b.localeCompare(a)));
    expect(list.map((item) => item.id).slice(0, 2)).toEqual(['n5-te-kudasai', 'n5-wa-desu']);

    const point = await request.get(grammarPoint);
    expect(point.status()).toBe(200);
    expect(point.headers()['cache-control']).toBe('private, no-store');
    const theory: unknown = await point.json();
    expect(theory).toEqual(expect.objectContaining({ id: 'n5-wa-desu', explanation: expect.any(String) }));
    expect(theory).not.toHaveProperty('exercises');

    for (const [path, status] of [[unknownPoint, 404], [invalidPoint, 400]] as const) {
      const error = await request.get(path);
      expect(error.status()).toBe(status);
      expect(error.headers()['cache-control']).toContain('no-store');
      const body: unknown = await error.json();
      expect(body).not.toHaveProperty('stack');
      expect(body).not.toHaveProperty('data');
    }

    for (const path of [grammarList, grammarPoint]) {
      expect((await guest.get(path)).status()).toBe(401);
    }
  } finally {
    await guest.dispose();
    await deleteUserByEmail(email);
  }
});
