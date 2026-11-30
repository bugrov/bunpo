import { Pool } from '@neondatabase/serverless';
import { mockNuxtImport, registerEndpoint } from '@nuxt/test-utils/runtime';
import { drizzle } from 'drizzle-orm/neon-serverless';
import type { H3Event } from 'h3';
import { readFileSync } from 'node:fs';
import { IncomingMessage, ServerResponse, STATUS_CODES } from 'node:http';
import { Socket } from 'node:net';
import { join } from 'node:path';
import { bufferLimitedRequestBody } from '../../server/utils/readJsonBody';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { zodValidator } from '../../server/utils/zodValidator';

const alice = '00000000-0000-4000-8000-000000000001';
const bob = '00000000-0000-4000-8000-000000000002';
const grammarId = 'n5-wa-desu';
const otherGrammarId = 'n5-te-kudasai';
const endpoint = '/api/test-grammar-favorite';
const lessons = new Map([grammarId, otherGrammarId].map((id) => [
  `grammar:n5:${id}.yaml`,
  readFileSync(join(import.meta.dirname, `../../content/grammar/n5/${id}.yaml`), 'utf-8'),
]));
const getKeys = vi.fn(() => Promise.resolve([...lessons.keys()]));
const bookmarks = new Set<string>();
const query = vi.fn(({ text }: { text: string }, params: string[]) => {
  const key = JSON.stringify(params);
  switch (text) {
    case 'select "grammar_id" from "grammar_favorites" where ("grammar_favorites"."user_id" = $1 and "grammar_favorites"."grammar_id" = $2) limit $3':
      return Promise.resolve({ rows: bookmarks.has(JSON.stringify(params.slice(0, 2))) ? [[params[1]]] : [] });
    case 'insert into "grammar_favorites" ("user_id", "grammar_id") values ($1, $2) on conflict ("user_id","grammar_id") do nothing':
      bookmarks.add(key);

      return Promise.resolve({ rows: [] });
    case 'delete from "grammar_favorites" where ("grammar_favorites"."user_id" = $1 and "grammar_favorites"."grammar_id" = $2)':
      bookmarks.delete(key);

      return Promise.resolve({ rows: [] });
    default:
      throw new Error(`Неожиданный SQL ${text}`);
  }
});
const pool = new Pool();
Object.defineProperty(pool, 'query', { value: query });
const db = drizzle(pool);
vi.mock('../../server/utils/db', () => ({ useDb: () => db }));

mockNuxtImport('setResponseStatus', () => (event: H3Event, code: number) => {
  event.node.res.statusCode = code;
  event.node.res.statusMessage = STATUS_CODES[code] ?? '';
});

const header = (event: H3Event, name: string) => event.web?.request?.headers.get(name) ?? event.node.req.headers[name];
const requireSession = vi.fn((event: H3Event) => {
  const id = header(event, 'x-test-user');
  if (!id) {
    throw createError({ statusCode: 401 });
  }

  return { user: { id } };
});

beforeAll(async () => {
  vi.stubGlobal('defineEventHandler', (handler: unknown) => handler);
  vi.stubGlobal('createError', createError);
  vi.stubGlobal('zodValidator', zodValidator);
  vi.stubGlobal('setResponseHeader', (event: H3Event, name: string, value: string) => event.node.res.setHeader(name, value));
  vi.stubGlobal('getRequestHeader', header);
  vi.stubGlobal('getRequestWebStream', (event: H3Event) => {
    const { req } = event.node;
    const body = 'body' in req && typeof req.body === 'string' ? req.body : undefined;

    return event.web?.request?.body ?? new Response(event._requestBody ?? body).body;
  });
  vi.stubGlobal('useStorage', () => ({ getKeys, getItem: (key: string) => Promise.resolve(lessons.get(key)) }));
  vi.stubGlobal('requireUserSession', requireSession);
  vi.stubGlobal('getValidatedRouterParams', (event: H3Event, validate: (value: unknown) => unknown) => {
    const result = validate({ id: header(event, 'x-test-grammar') });
    if (result === false) {
      throw createError({ statusCode: 400 });
    }

    return result;
  });
  const [get, put] = await Promise.all([
    import('../../server/api/grammar/[id]/favorite.get'),
    import('../../server/api/grammar/[id]/favorite.put'),
  ]);
  registerEndpoint(endpoint, get.default);
  registerEndpoint(endpoint, { method: 'PUT', handler: put.default });
});

afterAll(() => vi.unstubAllGlobals());

beforeEach(() => {
  vi.clearAllMocks();
  bookmarks.clear();
});

const request = (method: 'GET' | 'PUT', body?: unknown, user = alice, id = grammarId, contentType = 'application/json', expectedUser = user) =>
  $fetch.raw<unknown>(`${endpoint}?userId=${alice}`, {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: { 'x-test-user': user, 'x-test-grammar': id, 'content-type': contentType, 'x-bunpo-expected-user': expectedUser },
    ignoreResponseError: true,
  });

const expectPrivate = (response: Awaited<ReturnType<typeof request>>, status: number, data: unknown) => {
  expect(response.status).toBe(status);
  expect(response.headers.get('Cache-Control')).toBe('private, no-store');
  expect(response._data).toEqual(data);
};

describe('API избранного', () => {
  it('отклоняет сменившийся сеанс и ограничивает тело до чтения cookie', async () => {
    expectPrivate(await request('PUT', { favorite: true, padding: 'x'.repeat(4096) }), 413, {
      statusCode: 413, message: 'Запрос слишком большой',
    });
    expect(requireSession).not.toHaveBeenCalled();
    expectPrivate(await request('PUT', { favorite: true }, bob, grammarId, 'application/json', alice), 401, {
      statusCode: 401, message: 'Требуется вход',
    });
    expect(query).not.toHaveBeenCalled();
  });

  it('останавливает поток PUT после превышения лимита без Content-Length', async () => {
    const remaining = vi.fn();
    const req = Object.assign(new IncomingMessage(new Socket()), {
      headers: { 'transfer-encoding': 'chunked' },
      iterator: function* () {
        yield Buffer.alloc(900);
        yield Buffer.alloc(200);
        remaining();
      },
    });

    const event: Pick<H3Event, 'node'> = { node: { req, res: new ServerResponse(req) } };
    await expect(bufferLimitedRequestBody(event as H3Event, 1024)).rejects.toMatchObject({ statusCode: 413 });
    expect(remaining).not.toHaveBeenCalled();
    expect(Reflect.has(req, Symbol.for('h3RawBody'))).toBe(false);
  });

  it('отклоняет гостя до проверки темы и обращения к БД', async () => {
    for (const method of ['GET', 'PUT'] as const) {
      expectPrivate(await request(method, undefined, '', 'Bad_Id'), 401, { statusCode: 401, message: 'Требуется вход' });
    }
    expect(getKeys).not.toHaveBeenCalled();
    expect(query).not.toHaveBeenCalled();
  });

  it('возвращает 404 для темы без готового урока', async () => {
    for (const method of ['GET', 'PUT'] as const) {
      const response = await request(method, method === 'PUT' ? { favorite: true } : undefined, alice, 'n5-ka-question');
      expectPrivate(response, 404, { statusCode: 404, message: 'Пункт грамматики не найден' });
    }
    expect(query).not.toHaveBeenCalled();
  });

  it('отклоняет неверное, постороннее и слишком большое тело', async () => {
    for (const body of [{}, { favorite: 'false' }, { favorite: true, userId: bob }]) {
      expectPrivate(await request('PUT', body), 400, { statusCode: 400, message: 'Некорректный запрос' });
    }
    expectPrivate(await request('PUT', { favorite: true, padding: 'x'.repeat(4096) }), 413, {
      statusCode: 413, message: 'Запрос слишком большой',
    });
    expectPrivate(await request('PUT', { favorite: true }, alice, grammarId, 'text/plain'), 415, {
      statusCode: 415, message: 'Ожидается application/json',
    });
    expect(query).not.toHaveBeenCalled();
  });

  it('читает закладку и идемпотентно добавляет и удаляет её', async () => {
    expectPrivate(await request('GET'), 200, { favorite: false });
    for (const favorite of [true, false]) {
      expectPrivate(await request('PUT', { favorite }), 200, { favorite });
      expectPrivate(await request('PUT', { favorite }), 200, { favorite });
      expectPrivate(await request('GET'), 200, { favorite });
      expect(bookmarks.size).toBe(favorite ? 1 : 0);
    }
  });

  it('ограничивает операции владельцем из сессии и конкретной темой', async () => {
    expectPrivate(await request('PUT', { favorite: true }), 200, { favorite: true });
    expectPrivate(await request('PUT', { favorite: true }, bob), 200, { favorite: true });
    expectPrivate(await request('PUT', { favorite: true }, bob, otherGrammarId), 200, { favorite: true });
    expectPrivate(await request('PUT', { favorite: false }, bob), 200, { favorite: false });
    expectPrivate(await request('GET', undefined, bob), 200, { favorite: false });
    expectPrivate(await request('GET'), 200, { favorite: true });
    expectPrivate(await request('GET', undefined, bob, otherGrammarId), 200, { favorite: true });
  });

  it('скрывает внутренние ошибки БД при чтении и записи', async () => {
    const logError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      for (const method of ['GET', 'PUT'] as const) {
        query.mockRejectedValueOnce(new Error('Внутренняя ошибка PostgreSQL с деталями подключения'));
        const response = await request(method, method === 'PUT' ? { favorite: true } : undefined);
        expectPrivate(response, 500, { statusCode: 500, message: 'Не удалось обработать закладку' });
      }
      expect(logError.mock.calls.flat()).toEqual(['Не удалось обработать закладку', 'Не удалось обработать закладку']);
    } finally {
      logError.mockRestore();
    }
  });
});
