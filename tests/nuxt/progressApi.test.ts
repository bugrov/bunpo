import { mockNuxtImport, registerEndpoint } from '@nuxt/test-utils/runtime';
import type { H3Event } from 'h3';
import { IncomingMessage, ServerResponse, STATUS_CODES } from 'node:http';
import { Socket } from 'node:net';
import { Readable } from 'node:stream';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { toGrammarSummary } from '../../server/utils/grammar';
import { ProgressError, summarizeProgress } from '../../server/utils/progress';
import { readValidatedJsonBody } from '../../server/utils/readJsonBody';
import { zodValidator } from '../../server/utils/zodValidator';
import { progressGenerationSchema } from '#shared/schemas/progress';
import type { Exercise, GrammarPoint, GrammarSummary } from '#shared/types';

const services = vi.hoisted(() => ({
  loadGrammarPoints: vi.fn(),
  requireGrammarPoint: vi.fn(),
  getProgress: vi.fn(),
  completeTheory: vi.fn(),
  resetProgress: vi.fn(),
  startAttempt: vi.fn(),
  markReviewRuleViewed: vi.fn(),
  submitAttemptAnswer: vi.fn(),
}));

vi.mock('../../server/utils/grammar', async (original) => ({
  ...await original<typeof import('../../server/utils/grammar')>(),
  loadGrammarPoints: services.loadGrammarPoints,
  requireGrammarPoint: services.requireGrammarPoint,
}));
vi.mock('../../server/utils/progress', async (original) => ({
  ...await original<typeof import('../../server/utils/progress')>(),
  getProgress: services.getProgress,
  completeTheory: services.completeTheory,
  resetProgress: services.resetProgress,
}));
vi.mock('../../server/utils/reviewAttempts', () => ({
  startAttempt: services.startAttempt,
  markReviewRuleViewed: services.markReviewRuleViewed,
  submitAttemptAnswer: services.submitAttemptAnswer,
}));

mockNuxtImport('setResponseStatus', () => (event: H3Event, statusCode: number) => {
  event.node.res.statusCode = statusCode;
  event.node.res.statusMessage = STATUS_CODES[statusCode] ?? '';
});

const grammarId = 'n5-topic';
const attemptId = 'd1916d97-1541-4d85-a0cc-bd5ecb58ef75';
const requestId = 'a35a17de-9e91-44aa-b39e-d3ca7270ea8c';
const h3RawBody = Symbol.for('h3RawBody');
const time = new Date('2026-11-23T12:00:00Z');
const topic: GrammarPoint = {
  id: grammarId, title: 'Тема', summary: 'Описание', level: 'n5', register: 'neutral', status: 'reviewed',
  explanation: 'Теория', formation: [], examples: [], dialogues: [], pitfalls: [], prerequisites: [], related: [], tags: [], exercises: [],
};
const summary = '/api/test-progress';
const theory = '/api/test-progress-theory';
const start = '/api/test-progress-start';
const reset = '/api/test-progress-reset';
const rule = '/api/test-progress-rule';
const answers = '/api/test-progress-answer';

const header = (event: H3Event, name: string) => {
  const value = event.node.req.headers[name];

  return typeof value === 'string' ? value : undefined;
};

const request = (path: string, method: 'GET' | 'PUT' | 'POST' | 'DELETE', body?: unknown, user = 'alice') => $fetch.raw<unknown>(
  path,
  {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: { 'x-test-user': user, 'content-type': 'application/json' },
    ignoreResponseError: true,
  },
);

beforeAll(async () => {
  vi.stubGlobal('defineEventHandler', (handler: unknown) => handler);
  vi.stubGlobal('createError', createError);
  vi.stubGlobal('zodValidator', zodValidator);
  vi.stubGlobal('readValidatedJsonBody', readValidatedJsonBody);
  vi.stubGlobal('setResponseHeader', (event: H3Event, key: string, value: string) => event.node.res.setHeader(key, value));
  vi.stubGlobal('sendNoContent', (event: H3Event, code: number) => {
    event.node.res.statusCode = code;
    event.node.res.end();
  });
  vi.stubGlobal('getRequestHeader', header);
  vi.stubGlobal('getRequestWebStream', (event: H3Event) => {
    if (event.web?.request?.body) {
      return event.web.request.body;
    }
    if (event._requestBody !== undefined) {
      return new Response(event._requestBody).body;
    }
    const { req } = event.node;
    if (h3RawBody in req) {
      return new ReadableStream<Uint8Array>({
        async start(controller) {
          const cached: unknown = await Promise.resolve(req[h3RawBody]);
          if (cached instanceof Uint8Array) {
            controller.enqueue(cached);
          }
          controller.close();
        },
      });
    }
    const body = 'body' in req ? req.body : undefined;
    const bytes = Buffer.from(typeof body === 'string' ? body : JSON.stringify(body ?? {}));

    return new ReadableStream({ start: (controller) => {
      controller.enqueue(bytes);
      controller.close();
    } });
  });
  vi.stubGlobal('requireUserSession', (event: H3Event) => {
    const id = header(event, 'x-test-user');
    if (!id) {
      throw createError({ statusCode: 401 });
    }

    return { user: { id } };
  });
  vi.stubGlobal('getValidatedRouterParams', (event: H3Event, validate: (value: unknown) => unknown) => {
    const result = validate(event.context.params ?? { id: grammarId });
    if (result === false) {
      throw createError({ statusCode: 400 });
    }

    return result;
  });

  const [summaryApi, theoryApi, startApi, resetApi, ruleApi, answersApi] = await Promise.all([
    import('../../server/api/progress/index.get'),
    import('../../server/api/progress/[id]/theory.put'),
    import('../../server/api/progress/[id]/attempts.post'),
    import('../../server/api/progress/[id].delete'),
    import('../../server/api/attempts/[attemptId]/rule.put'),
    import('../../server/api/attempts/[attemptId]/answers.post'),
  ]);
  registerEndpoint(summary, summaryApi.default);
  registerEndpoint(theory, { method: 'PUT', handler: theoryApi.default });
  registerEndpoint(start, { method: 'POST', handler: startApi.default });
  registerEndpoint(reset, { method: 'DELETE', handler: resetApi.default });
  registerEndpoint(rule, { method: 'PUT', handler: (event) => {
    event.context.params = { attemptId };

    return ruleApi.default(event);
  } });
  registerEndpoint(answers, { method: 'POST', handler: (event) => {
    event.context.params = { attemptId: header(event, 'x-test-attempt') ?? attemptId };

    return answersApi.default(event);
  } });
});

beforeEach(() => {
  vi.resetAllMocks();
  services.loadGrammarPoints.mockResolvedValue([topic]);
  services.requireGrammarPoint.mockResolvedValue(topic);
});

afterAll(() => vi.unstubAllGlobals());

describe('приватные API прогресса', () => {
  it('отклоняет гостей до разбора входа и обращения к сервисам', async () => {
    for (const [path, method] of [[summary, 'GET'], [theory, 'PUT'], [start, 'POST'], [reset, 'DELETE'], [rule, 'PUT'], [answers, 'POST']] as const) {
      const response = await request(path, method, undefined, '');
      expect(response.status).toBe(401);
      expect(response.headers.get('Cache-Control')).toBe('private, no-store');
      expect(response._data).toEqual({ statusCode: 401, message: 'Требуется вход' });
    }
    for (const service of Object.values(services)) {
      expect(service).not.toHaveBeenCalled();
    }
  });

  it('использует владельца из сессии для сводки и не раскрывает ключи через очередь', async () => {
    const nextTopic = { ...toGrammarSummary(topic), id: 'n5-next' };
    const nextDue = new Date(time.getTime() + 60_000);
    const row = { grammarId, generation: 0, reviewRevision: 1, theoryCompletedAt: time, passedAt: time, dueAt: time, hasCard: true };
    services.getProgress.mockImplementation((userId: string, topics: GrammarSummary[]) => summarizeProgress(userId === 'alice' ? [
      row, { ...row, grammarId: nextTopic.id, passedAt: null, dueAt: nextDue },
    ] : [], [...topics, nextTopic], time));

    const first = await request(summary, 'GET');
    const second = await request(`${summary}?userId=alice`, 'GET', undefined, 'bob');
    expect(first.status).toBe(200);
    expect(first.headers.get('Cache-Control')).toBe('private, no-store');
    expect(first._data).toMatchObject({
      counts: { learned: 1, inProgress: 1, due: 1 },
      dueTopics: [{ dueAt: time.toISOString(), topic: toGrammarSummary(topic) }],
      nextReview: { dueAt: nextDue.toISOString(), topic: nextTopic },
    });
    expect(JSON.stringify(first._data)).not.toContain('"exercises"');
    expect(second._data).toEqual({ counts: { learned: 0, inProgress: 0, due: 0 }, topics: {}, dueTopics: [], nextReview: null });
    expect(services.getProgress).toHaveBeenLastCalledWith('bob', [toGrammarSummary(topic)]);
  });

  it('фиксирует теорию и открывает правило для владельца попытки', async () => {
    services.completeTheory.mockResolvedValue({ generation: 0, theoryCompletedAt: time, passedAt: null, dueAt: null, due: false });
    const { exercises: _exercises, ...theoryDto } = topic;
    services.markReviewRuleViewed.mockResolvedValue({ ruleViewed: true, theory: theoryDto });

    const saved = await request(theory, 'PUT', { generation: 0 });
    expect(saved.status).toBe(200);
    expect(saved._data).toEqual({ generation: 0, theoryCompletedAt: time.toISOString(), passedAt: null, dueAt: null, due: false });
    expect(services.completeTheory).toHaveBeenCalledWith('alice', grammarId, 0);

    const hint = await request(rule, 'PUT', {});
    expect(hint.status).toBe(200);
    expect(hint._data).toEqual({ ruleViewed: true, theory: theoryDto });
    expect(services.markReviewRuleViewed).toHaveBeenCalledWith('alice', attemptId);
  });

  it('не принимает недоверенный результат, превышение лимита и неверный формат', async () => {
    const input = { requestId, step: 0, answer: { type: 'choice', index: 0 } };
    const forged = await request(answers, 'POST', { ...input, passed: true, userId: 'bob' });
    expect(forged.status).toBe(400);
    expect(forged._data).toEqual({ statusCode: 400, message: 'Некорректный запрос' });
    const large = await request(answers, 'POST', { ...input, padding: 'あ'.repeat(6000) });
    expect(large.status).toBe(413);
    const wrongType = await $fetch.raw<unknown>(answers, {
      method: 'POST',
      headers: { 'x-test-user': 'alice', 'content-type': 'application/json-extra' },
      body: JSON.stringify(input),
      ignoreResponseError: true,
    });
    expect(wrongType.status).toBe(415);
    expect(wrongType.headers.get('Cache-Control')).toBe('private, no-store');
    const wrongId = await $fetch.raw<unknown>(answers, {
      method: 'POST',
      body: input,
      headers: { 'x-test-user': 'alice', 'x-test-attempt': 'wrong' },
      ignoreResponseError: true,
    });
    expect(wrongId.status).toBe(400);
    expect(services.submitAttemptAnswer).not.toHaveBeenCalled();
  });

  it('ограничивает байты Node-потока без Content-Length', async () => {
    const req = Object.assign(Readable.from([Buffer.from('{"generation":'), Buffer.from('0'.repeat(32))]), {
      headers: { 'content-type': 'application/json' },
    });
    const event = { node: { req } };
    await expect(readValidatedJsonBody(event as H3Event, progressGenerationSchema, 16)).rejects.toMatchObject({ statusCode: 413 });
  });

  it('читает сохранённое H3 тело после чтения сессии и применяет лимит к его байтам', async () => {
    const eventWithCachedBody = (body: string) => {
      const req = Object.assign(new IncomingMessage(new Socket()), {
        headers: { 'content-type': 'application/json' },
        [h3RawBody]: Promise.resolve(Buffer.from(body)),
      });
      req.push(null);
      const event: Pick<H3Event, 'node'> = { node: { req, res: new ServerResponse<IncomingMessage>(req) } };

      return event as H3Event;
    };
    await expect(readValidatedJsonBody(eventWithCachedBody('{"generation":0}'), progressGenerationSchema, 16))
      .resolves.toEqual({ generation: 0 });
    await expect(readValidatedJsonBody(eventWithCachedBody('{"generation": 0}'), progressGenerationSchema, 16))
      .rejects.toMatchObject({ statusCode: 413 });
  });

  it('открывает и продолжает попытки, раскрывая только текст задания', async () => {
    const exercises = [
      [{ type: 'choice', prompt: 'Выбор', options: ['A', 'B'], answerIndex: 0 }, undefined, { type: 'choice', prompt: 'Выбор', options: ['A', 'B'] }],
      [{ type: 'cloze', text: 'До{{ответ|вариант}}после', translation: 'Перевод' }, undefined, {
        type: 'cloze', translation: 'Перевод', segments: [{ kind: 'text', text: 'До' }, { kind: 'blank' }, { kind: 'text', text: 'после' }],
      }],
      [{ type: 'reorder', words: ['A', 'B', 'C'], translation: 'Перевод' }, [2, 0, 1], { type: 'reorder', words: ['C', 'A', 'B'], translation: 'Перевод' }],
      [{ type: 'translate', prompt: 'Перевод', answers: ['Ответ'] }, undefined, { type: 'translate', prompt: 'Перевод' }],
    ] satisfies [Exercise, number[] | undefined, object][];

    for (const [exercise, reorderOrder, expected] of exercises) {
      services.startAttempt.mockResolvedValue({ created: exercise.type === 'choice', turn: { attemptId, step: 0, total: 5, solved: 0, exercise, reorderOrder } });
      const response = await request(start, 'POST', { mode: 'lesson', generation: 0 });
      expect(response.status).toBe(exercise.type === 'choice' ? 201 : 200);
      expect(response._data).toEqual({ attemptId, step: 0, total: 5, solved: 0, exercise: expected });
      expect(services.startAttempt).toHaveBeenLastCalledWith('alice', topic, { mode: 'lesson', generation: 0 });
    }
  });

  it('сохраняет результат повтора запроса и скрывает чужую попытку', async () => {
    const answer = { requestId, step: 4, answer: { type: 'choice', index: 0 } };
    const submitted = { feedback: { correct: true, correctAnswer: 'A' }, next: null, result: {
      total: 5, firstTryCorrect: 5, mistakes: 0, accuracy: 1, passed: true, grade: 'good',
    }, dueAt: time };
    services.submitAttemptAnswer.mockImplementation((userId: string) => {
      if (userId !== 'alice') {
        throw new ProgressError('not-found');
      }

      return submitted;
    });
    const first = await request(answers, 'POST', answer);
    const repeated = await request(answers, 'POST', answer);
    const foreign = await request(answers, 'POST', answer, 'bob');
    expect(first.status).toBe(200);
    expect(first._data).toEqual({ ...submitted, dueAt: time.toISOString() });
    expect(repeated._data).toEqual(first._data);
    expect(foreign.status).toBe(404);
    expect(foreign._data).toEqual({ statusCode: 404, message: 'Попытка не найдена', code: 'not-found' });
    expect(services.submitAttemptAnswer).toHaveBeenLastCalledWith('bob', attemptId, answer);
  });

  it('различает успешный сброс, конфликт поколения и внутреннюю ошибку', async () => {
    const response = await request(reset, 'DELETE', { generation: 0 });
    expect(response.status).toBe(204);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(services.resetProgress).toHaveBeenCalledWith('alice', grammarId, 0);

    services.resetProgress.mockRejectedValueOnce(new ProgressError('state-changed'));
    const conflict = await request(reset, 'DELETE', { generation: 0 });
    expect(conflict.status).toBe(409);
    expect(conflict._data).toMatchObject({ code: 'state-changed' });

    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      services.resetProgress.mockRejectedValueOnce(new Error('внутренний SQL с персональными данными'));
      const failed = await request(reset, 'DELETE', { generation: 0 });
      expect(failed.status).toBe(500);
      expect(failed._data).toEqual({ statusCode: 500, message: 'Не удалось обработать прогресс' });
      expect(errorLog).toHaveBeenCalledWith('Ошибка API прогресса');
    } finally {
      errorLog.mockRestore();
    }
  });
});
