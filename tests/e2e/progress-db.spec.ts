import { readFileSync } from 'node:fs';
import { Pool } from '@neondatabase/serverless';
import { expect, test as base } from '@playwright/test';
import type { APIRequestContext } from '@playwright/test';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/neon-serverless';
import { parse } from 'yaml';
import { requireTestDatabaseUrl } from '../../config/testDatabase';
import { reviewLog, reviewState, users } from '../../server/db/schema';
import { grammarPointSchema } from '../../shared/schemas/grammar';
import type { AttemptAnswerDto, AttemptStart, AttemptTurnDto, ExerciseAnswer, ExercisePrompt, ProgressDto } from '../../shared/types';
import { parseCloze } from '../../shared/utils/cloze';
import { uniqueEmail } from './helpers/users';

const id = 'n5-wa-desu';
const topicPath = `/api/progress/${id}`;
const theoryPath = `${topicPath}/theory`;
const startPath = `${topicPath}/attempts`;
const topic = grammarPointSchema.parse(parse(readFileSync(new URL('../../content/grammar/n5/n5-wa-desu.yaml', import.meta.url), 'utf8')) as unknown);

const answerFor = (prompt: ExercisePrompt, correct: boolean): ExerciseAnswer => {
  for (const exercise of topic.exercises) {
    switch (prompt.type) {
      case 'choice':
        if (exercise.type === 'choice' && exercise.prompt === prompt.prompt) {
          return { type: 'choice', index: correct ? exercise.answerIndex : (exercise.answerIndex + 1) % exercise.options.length };
        }
        break;
      case 'cloze':
        if (exercise.type === 'cloze' && exercise.translation === prompt.translation) {
          return { type: 'cloze', inputs: parseCloze(exercise.text).flatMap((segment) =>
            segment.kind === 'blank' ? [correct ? (segment.answers[0] ?? '') : '誤答'] : [],
          ) };
        }
        break;
      case 'reorder':
        if (exercise.type === 'reorder' && exercise.translation === prompt.translation) {
          return { type: 'reorder', words: correct ? exercise.words : [...exercise.words].reverse() };
        }
        break;
      case 'translate':
        if (exercise.type === 'translate' && exercise.prompt === prompt.prompt) {
          return { type: 'translate', text: correct ? (exercise.answers[0] ?? '') : '誤答' };
        }
        break;
    }
  }
  throw new Error('У выданного упражнения нет ответа в тестовой теме');
};

const answerPath = (attemptId: string) => `/api/attempts/${attemptId}/answers`;
const submission = (turn: AttemptTurnDto, correct = true) => ({
  step: turn.step, requestId: crypto.randomUUID(), answer: answerFor(turn.exercise, correct),
});

const progress = async (request: APIRequestContext) => {
  const response = await request.get('/api/progress');
  expect(response.status()).toBe(200);

  return await response.json() as ProgressDto;
};

const start = async (request: APIRequestContext, data: AttemptStart) => {
  const response = await request.post(startPath, { data });
  expect([200, 201]).toContain(response.status());

  return await response.json() as AttemptTurnDto;
};

const finish = async (request: APIRequestContext, first: AttemptTurnDto, mistakes = 0) => {
  let turn: AttemptTurnDto | null = first;
  while (turn) {
    const body = submission(turn, turn.step >= mistakes);
    const response = await request.post(answerPath(turn.attemptId), { data: body });
    expect(response.status()).toBe(200);
    const result = await response.json() as AttemptAnswerDto;
    if (result.result) {
      return { ...result, result: result.result, body };
    }
    turn = result.next;
  }
  throw new Error('Попытка завершилась без результата');
};

const lastTurn = async (request: APIRequestContext, first: AttemptTurnDto) => {
  let turn = first;
  while (turn.solved < turn.total - 1) {
    const response = await request.post(answerPath(turn.attemptId), { data: submission(turn) });
    expect(response.status()).toBe(200);
    const { next } = await response.json() as AttemptAnswerDto;
    if (!next) {
      throw new Error('Нет следующего упражнения');
    }
    turn = next;
  }

  return turn;
};

const createDb = (pool: Pool) => drizzle(pool);
const test = base.extend<{ db: ReturnType<typeof createDb>; register: (request: APIRequestContext) => Promise<string> }>({
  // eslint-disable-next-line no-empty-pattern -- Playwright требует явно перечислить зависимости фикстуры.
  db: async ({}, use) => {
    const pool = new Pool({ connectionString: requireTestDatabaseUrl() });
    try {
      await use(createDb(pool));
    } finally {
      await pool.end();
    }
  },
  register: async ({ db }, use) => {
    const emails: string[] = [];
    try {
      await use(async (request) => {
        const email = uniqueEmail();
        emails.push(email);
        const response = await request.post('/api/auth/register', {
          data: { email, displayName: 'Тестовый ученик', password: 'test-fixture-password' },
        });
        expect(response.status()).toBe(200);
        const user = await response.json() as { id: string };

        return user.id;
      });
    } finally {
      for (const email of emails) {
        await db.delete(users).where(eq(users.email, email));
      }
    }
  },
});

const readState = async (db: ReturnType<typeof createDb>, userId: string) => {
  const [state] = await db.select().from(reviewState).where(eq(reviewState.userId, userId));
  if (!state) {
    throw new Error('Состояние темы отсутствует');
  }

  return state;
};

const setDue = async (db: ReturnType<typeof createDb>, userId: string, revision?: number) => {
  const { card } = await readState(db, userId);
  if (!card) {
    throw new Error('Карточка FSRS отсутствует');
  }
  await db.update(reviewState).set({
    dueAt: new Date(Date.now() - 60_000),
    card: { ...card, lastReviewAt: new Date(Date.now() - 86_400_000).toISOString() },
    ...(revision === undefined ? {} : { reviewRevision: revision }),
  }).where(eq(reviewState.userId, userId));
};

test.describe('прогресс в тестовой ветке Neon', { tag: '@db' }, () => {
  test('сохраняет урок, Good / Hard / Again и ручной результат, изолирует пользователей и сбрасывает активный прогресс',
    async ({ db, register, request, playwright, baseURL }) => {
      const user = await register(request);
      const other = await playwright.request.newContext({ baseURL });
      try {
        await register(other);
        expect((await progress(request)).counts).toEqual({ learned: 0, inProgress: 0, due: 0 });
        const theory = await Promise.all([0, 0].map((generation) => request.put(theoryPath, { data: { generation } })));
        expect(theory.map((response) => response.status())).toEqual([200, 200]);
        expect(await theory[0]?.json()).toEqual(await theory[1]?.json());
        expect((await progress(request)).counts.inProgress).toBe(1);

        const starts = await Promise.all([0, 0].map((generation) => request.post(startPath, { data: { mode: 'lesson', generation } })));
        expect(starts.map((response) => response.status()).sort()).toEqual([200, 201]);
        const first = await starts[0]?.json() as AttemptTurnDto;
        expect(await starts[1]?.json()).toEqual(first);
        expect(JSON.stringify(first)).not.toMatch(/"answerIndex"|"answers"|"correctAnswer"/);
        expect((await other.post(answerPath(first.attemptId), { data: submission(first) })).status()).toBe(404);
        expect((await request.post(answerPath(first.attemptId), { data: { ...submission(first), passed: true } })).status()).toBe(400);
        const learned = await finish(request, first);
        expect(learned.result).toMatchObject({ grade: 'good', passed: true });
        const initial = await readState(db, user);
        expect(initial.card).toMatchObject({ version: 1, cardId: first.attemptId, reps: 1 });
        expect(initial.dueAt?.toISOString()).toBe(learned.dueAt);
        expect((await progress(other)).topics).toEqual({});

        for (const [grade, mistakes] of [['good', 0], ['hard', 1], ['again', 2]] as const) {
          await setDue(db, user);
          const [assignment] = (await progress(request)).dueTopics;
          if (!assignment) {
            throw new Error('Назначенное повторение отсутствует');
          }
          expect(assignment.topic.id).toBe(id);
          const review = await start(request, { mode: 'review', generation: assignment.generation, reviewRevision: assignment.reviewRevision });
          if (grade === 'hard') {
            const rule = await request.put(`/api/attempts/${review.attemptId}/rule`, { data: {} });
            expect(rule.status()).toBe(200);
            expect(await rule.json()).toMatchObject({ ruleViewed: true });
          }
          const saved = await finish(request, review, mistakes);
          expect(saved.result.grade).toBe(grade);
          const after = await readState(db, user);
          expect(after.reviewRevision).toBe(assignment.reviewRevision + 1);
          expect(after.passedAt).toEqual(initial.passedAt);
          expect(after.card?.cardId).toBe(initial.card?.cardId);
          expect(after.dueAt?.toISOString()).toBe(saved.dueAt);
          const replay = await request.post(answerPath(review.attemptId), { data: saved.body });
          expect(replay.status()).toBe(200);
          const { body: _body, ...response } = saved;
          expect(await replay.json()).toEqual(response);
          expect(await readState(db, user)).toEqual(after);
        }

        const beforeManual = await readState(db, user);
        const manual = await start(request, { mode: 'manual', generation: 0 });
        await finish(request, manual, 1);
        expect(await readState(db, user)).toEqual(beforeManual);
        await setDue(db, user);
        expect((await progress(request)).counts.due).toBe(1);
        expect((await other.delete(topicPath, { data: { generation: 0 } })).status()).toBe(204);
        expect((await progress(request)).counts.learned).toBe(1);
        expect((await request.delete(topicPath, { data: { generation: 0 } })).status()).toBe(204);
        expect((await request.delete(topicPath, { data: { generation: 0 } })).status()).toBe(204);
        expect((await progress(request)).counts).toEqual({ learned: 0, inProgress: 0, due: 0 });
        expect(await readState(db, user)).toMatchObject({ generation: 1, card: null, dueAt: null, passedAt: null });
        const logs = await db.select().from(reviewLog).where(eq(reviewLog.userId, user));
        expect(logs).toHaveLength(5);
        expect(logs.every(({ completedAt }) => completedAt)).toBe(true);
        expect(logs.find(({ mode }) => mode === 'manual')).toMatchObject({ fsrsRating: null, dueAfter: null });
      } finally {
        await other.dispose();
      }
    });

  test('завершение и сброс под одной блокировкой не восстанавливают старый прогресс', async ({ db, request, register }) => {
    const user = await register(request);
    expect((await request.put(theoryPath, { data: { generation: 0 } })).status()).toBe(200);
    const turn = await lastTurn(request, await start(request, { mode: 'lesson', generation: 0 }));
    const body = submission(turn);
    const [answer, reset] = await Promise.all([
      request.post(answerPath(turn.attemptId), { data: body }),
      request.delete(topicPath, { data: { generation: 0 } }),
    ]);
    expect([200, 404, 409]).toContain(answer.status());
    expect(reset.status()).toBe(204);
    expect(await readState(db, user)).toMatchObject({ generation: 1, card: null, dueAt: null, passedAt: null });
    expect([404, 409]).toContain((await request.post(answerPath(turn.attemptId), { data: body })).status());
    const logs = await db.select().from(reviewLog).where(eq(reviewLog.userId, user));
    expect(logs).toHaveLength(answer.ok() ? 1 : 0);
  });

  test('ошибка записи карточки откатывает финальный результат попытки', async ({ db, request, register }) => {
    const user = await register(request);
    expect((await request.put(theoryPath, { data: { generation: 0 } })).status()).toBe(200);
    await finish(request, await start(request, { mode: 'lesson', generation: 0 }));
    // Переполнение integer провоцирует ошибку второй записи транзакции только для этой фикстуры.
    await setDue(db, user, 2_147_483_647);
    const turn = await lastTurn(request, await start(request, { mode: 'review', generation: 0, reviewRevision: 2_147_483_647 }));
    const [before] = await db.select().from(reviewLog).where(eq(reviewLog.id, turn.attemptId));
    const state = await readState(db, user);
    expect((await request.post(answerPath(turn.attemptId), { data: submission(turn) })).status()).toBe(500);
    expect((await db.select().from(reviewLog).where(eq(reviewLog.id, turn.attemptId)))[0]).toEqual(before);
    expect(await readState(db, user)).toEqual(state);
  });
});
