import { mockNuxtImport, registerEndpoint } from '@nuxt/test-utils/runtime';
import { readFileSync } from 'node:fs';
import type { ServerResponse } from 'node:http';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseGrammarYaml } from '#shared/utils/grammarYaml';

mockNuxtImport('setResponseStatus', () => (
  event: { node: { res: ServerResponse } },
  status: number,
  statusText: string,
) => {
  event.node.res.statusCode = status;
  event.node.res.statusMessage = statusText;
});

describe('контракт API грамматики с сессией', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('возвращает список, тему и безопасные ошибки без БД', async () => {
    const readPoint = (file: string) => parseGrammarYaml(readFileSync(
      join(import.meta.dirname, '../../content/grammar', `${file}.yaml`),
      'utf8',
    ));
    const points = [readPoint('n4/n4-chau'), readPoint('n5/n5-wa-desu'), readPoint('n5/n5-te-kudasai')];
    const requireSession = vi.fn().mockResolvedValue({ user: { id: 'test-user' } });
    const loadPoints = vi.fn().mockResolvedValue(points);
    let requestId = '';

    vi.stubGlobal('defineEventHandler', (handler: unknown) => handler);
    vi.stubGlobal('requireUserSession', requireSession);
    vi.stubGlobal('loadGrammarPoints', loadPoints);
    vi.stubGlobal('setResponseHeader', (event: { node: { res: ServerResponse } }, name: string, value: string) => {
      event.node.res.setHeader(name, value);
    });
    vi.stubGlobal('createError', createError);
    vi.stubGlobal('getValidatedRouterParams', (_event: unknown, validate: (params: { id: string }) => unknown) => {
      const result = validate({ id: requestId });

      if (result === false) {
        throw createError({ status: 400, message: 'Технические детали' });
      }

      return result;
    });
    const { zodValidator } = await import('../../server/utils/zodValidator');
    vi.stubGlobal('zodValidator', zodValidator);
    const { defineGrammarHandler } = await import('../../server/utils/grammarHandler');
    vi.stubGlobal('defineGrammarHandler', defineGrammarHandler);
    const { default: list } = await import('../../server/api/grammar/index.get');
    const { default: detail } = await import('../../server/api/grammar/[id].get');

    registerEndpoint('/api/test-grammar-list', (event) => list(event));
    registerEndpoint('/api/test-grammar-detail', (event) => detail(event));

    const summaries = await $fetch.raw<unknown[], '/api/test-grammar-list'>('/api/test-grammar-list');
    expect(summaries.status).toBe(200);
    expect(summaries.headers.get('Cache-Control')).toBe('private, no-store');
    expect(summaries._data).toMatchObject([{ id: 'n5-te-kudasai' }, { id: 'n5-wa-desu' }, { id: 'n4-chau' }]);
    expect(summaries._data?.[0]).not.toHaveProperty('exercises');

    requestId = 'n5-wa-desu';
    const fetchDetail = () => $fetch.raw<unknown, '/api/test-grammar-detail'>(
      '/api/test-grammar-detail', { ignoreResponseError: true },
    );
    const point = await fetchDetail();
    expect(point.status).toBe(200);
    expect(point.headers.get('Cache-Control')).toBe('private, no-store');
    expect(point._data).toMatchObject({ id: requestId, explanation: points[1]?.explanation });
    expect(point._data).not.toHaveProperty('exercises');
    expect(requireSession).toHaveBeenCalledTimes(2);

    requestId = 'n5-unknown';
    const unknown = await fetchDetail();
    expect(unknown.status).toBe(404);
    expect(unknown.headers.get('Cache-Control')).toBe('private, no-store');
    expect(unknown._data).toEqual({ statusCode: 404, message: 'Пункт грамматики не найден' });

    requestId = 'Bad_Id';
    const bad = await fetchDetail();
    expect(bad.status).toBe(400);
    expect(bad.headers.get('Cache-Control')).toBe('private, no-store');
    expect(bad._data).toEqual({ statusCode: 400, message: 'Некорректный адрес урока' });
    expect(loadPoints).toHaveBeenCalledTimes(3);
  });
});
