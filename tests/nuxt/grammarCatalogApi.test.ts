import { mockNuxtImport, registerEndpoint } from '@nuxt/test-utils/runtime';
import type { H3Event } from 'h3';
import { STATUS_CODES } from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CatalogTopicProgress, GrammarCatalogResponse, GrammarSummary } from '#shared/types';
import { zodValidator } from '../../server/utils/zodValidator';

const sources = vi.hoisted(() => ({ catalog: vi.fn(), progress: vi.fn(), favorites: vi.fn() }));
vi.mock('../../server/utils/grammar', () => ({ loadGrammarCatalog: sources.catalog }));
vi.mock('../../server/utils/progress', () => ({ getCatalogProgress: sources.progress }));
vi.mock('../../server/utils/grammarFavorites', () => ({ getGrammarFavoriteIds: sources.favorites }));

mockNuxtImport('setResponseStatus', () => (event: H3Event, status: number) => {
  event.node.res.statusCode = status;
  event.node.res.statusMessage = STATUS_CODES[status] ?? '';
});

const path = '/api/test-grammar-catalog';
const topics: GrammarSummary[] = Array.from({ length: 45 }, (_, index) => {
  const level = index % 2 === 0 ? 'n4' : 'n5';
  const id = `${level}-topic-${String(45 - index)}`;

  return { id, level, register: 'neutral', status: 'reviewed', title: id, summary: 'Описание' };
});
const ids = topics.map(({ id }) => id);
const [startedId = '', learnedId = '', otherStartedId = ''] = ids;
const date = '2026-11-23T12:00:00.000Z';
const started = { theoryCompletedAt: date, passedAt: null, due: true };
const get = (query = '') => $fetch.raw<GrammarCatalogResponse>(`${path}${query}`, { retry: 0, ignoreResponseError: true });
const pageIds = (data: GrammarCatalogResponse | undefined) => data?.items.map(({ topic }) => topic.id);

beforeAll(async () => {
  vi.stubGlobal('defineEventHandler', (handler: unknown) => handler);
  vi.stubGlobal('requireUserSession', () => Promise.resolve({ user: { id: 'catalog-owner' } }));
  vi.stubGlobal('getRequestHeader', (event: H3Event, name: string) => event.node.req.headers[name]);
  vi.stubGlobal('setResponseHeader', (event: H3Event, name: string, value: string) => event.node.res.setHeader(name, value));
  vi.stubGlobal('zodValidator', zodValidator);
  vi.stubGlobal('getValidatedQuery', (event: H3Event, validate: (query: unknown) => unknown) => {
    const params = new URL(event.node.req.url ?? '/', 'http://test.local').searchParams;
    const query = Object.fromEntries([...params.keys()].map((key) => {
      const values = params.getAll(key);

      return [key, values.length === 1 ? values[0] : values];
    }));
    const result = validate(query);
    if (result === false) {
      throw createError({ statusCode: 400 });
    }

    return result;
  });
  vi.stubGlobal('createError', createError);
  const { defineGrammarHandler } = await import('../../server/utils/grammarHandler');
  vi.stubGlobal('defineGrammarHandler', defineGrammarHandler);
  const { default: handler } = await import('../../server/api/grammar/index.get');
  registerEndpoint(path, (event) => handler(event));
});

afterAll(() => vi.unstubAllGlobals());

beforeEach(() => {
  vi.resetAllMocks();
  sources.catalog.mockResolvedValue({ topics, positionById: new Map(ids.map((id, index) => [id, index * 2])) });
  sources.progress.mockResolvedValue(new Map<string, CatalogTopicProgress>([
    [startedId, started], [learnedId, { ...started, passedAt: date }], [otherStartedId, started],
  ]));
  sources.favorites.mockResolvedValue(new Set([startedId, learnedId, ids[4]]));
});

describe('серверный каталог', () => {
  it('сохраняет учебный порядок и отдаёт порции 20/20/остаток', async () => {
    const first = await get();
    const second = await get(`?after=${first._data?.nextCursor ?? ''}`);
    const third = await get(`?after=${second._data?.nextCursor ?? ''}`);

    expect(first.status).toBe(200);
    expect(first.headers.get('Cache-Control')).toBe('private, no-store');
    expect([first._data, second._data, third._data].map((page) => page?.items.length)).toEqual([20, 20, 5]);
    expect([first, second, third].flatMap((response) => pageIds(response._data))).toEqual(ids);
    expect(first._data).toMatchObject({ total: 45, hasMore: true, availability: { progress: true, favorites: true } });
    expect(third._data).toMatchObject({ total: 45, hasMore: false, nextCursor: null });
    expect(sources.progress).toHaveBeenCalledWith('catalog-owner');
    expect(sources.favorites).toHaveBeenCalledWith('catalog-owner');
  });

  it('комбинирует фильтры до подсчёта и ищет курсор даже вне отфильтрованного списка', async () => {
    const all = await get('?level=n4&studyStatus=started&favoritesOnly=true');
    expect(pageIds(all._data)).toEqual([startedId]);
    expect(all._data).toMatchObject({ total: 1, items: [{ favorite: true, progress: started }] });
    const page = await get(`?level=n4&studyStatus=started&favoritesOnly=false&after=${learnedId}`);
    expect(pageIds(page._data)).toEqual([otherStartedId]);
    expect(page._data?.total).toBe(2);
  });

  it('отклоняет некорректный query и устаревший курсор до чтения персональных данных', async () => {
    for (const query of ['?level=N6', '?level=n4&level=n5', '?favoritesOnly=0', '?after=invalid', '?unknown=true']) {
      expect((await get(query)).status).toBe(400);
    }
    expect((await get('?after=n5-removed')).status).toBe(409);
    expect(sources.progress).not.toHaveBeenCalled();
    expect(sources.favorites).not.toHaveBeenCalled();
  });

  it('сохраняет доступные фильтры и отличает сбой от отсутствия персональных данных', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      sources.progress.mockRejectedValueOnce(new Error('Прогресс недоступен'));
      const withoutProgress = await get('?level=n4&studyStatus=fresh&favoritesOnly=true');
      expect(pageIds(withoutProgress._data)).toEqual([startedId, ids[4]]);
      expect(withoutProgress._data).toMatchObject({ availability: { progress: false, favorites: true }, total: 2 });
      expect(withoutProgress._data?.items.every(({ progress }) => progress === null)).toBe(true);

      sources.favorites.mockRejectedValue(new Error('Избранное недоступно'));
      const withoutFavorites = await get('?studyStatus=learned&favoritesOnly=true');
      expect(pageIds(withoutFavorites._data)).toEqual([learnedId]);
      expect(withoutFavorites._data).toMatchObject({ availability: { progress: true, favorites: false }, items: [{ favorite: null }] });

      sources.progress.mockRejectedValueOnce(new Error('Прогресс недоступен'));
      const base = await get('?level=n5&studyStatus=learned&favoritesOnly=true');
      expect(base._data).toMatchObject({ total: 22, availability: { progress: false, favorites: false }, hasMore: true });
      expect(base._data?.items.every(({ topic, progress, favorite }) => topic.level === 'n5' && progress === null && favorite === null)).toBe(true);
    } finally {
      log.mockRestore();
    }
  });
});
