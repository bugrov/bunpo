import { createHash } from 'node:crypto';
import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { describe, expect, it, vi } from 'vitest';
import { reviewLog, reviewState } from '../../server/db/schema';
import type { ReviewLog, ReviewState } from '../../server/types';
import { scheduleReview } from '../../server/utils/fsrs';
import { resetProgress, summarizeProgress } from '../../server/utils/progress';
import { markReviewRuleViewed, startAttempt, submitAttemptAnswer } from '../../server/utils/reviewAttempts';
import type { AttemptSubmission, Exercise } from '../../shared/types';

const { getDb, getTopics } = vi.hoisted(() => ({ getDb: vi.fn(), getTopics: vi.fn() }));
vi.mock('../../server/utils/db', () => ({ useDb: getDb }));
vi.mock('../../server/utils/grammar', () => ({ loadGrammarPoints: getTopics }));

const setup = async (mode: ReviewLog['mode'] = 'review') => {
  const userId = 'user';
  const grammarId = 'n5-topic';
  const firstLesson = new Date('2026-01-01T12:00:00Z');
  const exercises: Exercise[] = Array.from({ length: 6 }, () => ({
    type: 'choice',
    prompt: 'Продолжите предложение',
    options: ['Вариант А', 'Вариант Б'],
    answerIndex: 1,
  }));
  const state: ReviewState = {
    userId,
    grammarId,
    generation: 0,
    reviewRevision: mode === 'lesson' ? 0 : 1,
    theoryCompletedAt: firstLesson,
    passedAt: mode === 'lesson' ? null : firstLesson,
    ...(mode === 'lesson' ? { card: null, dueAt: null } : await scheduleReview('card', 'good', firstLesson)),
  };
  const log: ReviewLog = {
    id: 'attempt',
    userId,
    grammarId,
    mode,
    generation: 0,
    startedAt: firstLesson,
    completedAt: null,
    attempt: {
      contentVersion: createHash('sha256').update(JSON.stringify({ exercises, answerPolicy: 'single-answer-v2' })).digest('hex'),
      exerciseIndexes: [0, 1, 2, 3, 4],
      reorderOrders: {},
      queue: [4],
      firstAttempt: { 0: true, 1: true, 2: true, 3: true },
      step: 4,
      reviewRevision: 1,
    },
    ruleViewed: false,
    lastAnswer: null,
    result: null,
    fsrsRating: null,
    dueBefore: null,
    dueAfter: null,
  };
  const dialect = new PgDialect();
  let exists = true;
  const matchesOwner = (where: SQL) => {
    const { params } = dialect.sqlToQuery(where);

    return exists && params[0] === userId && (params[1] === log.id
      || (params[1] === grammarId && params[2] === log.mode && !log.completedAt));
  };
  const deleteWhere = vi.fn((where: SQL) => {
    const { sql, params } = dialect.sqlToQuery(where);
    if (params[0] === userId && params[1] === grammarId) {
      exists = sql.includes('"review_log"."completed_at" is null') && log.completedAt !== null;
    }
  });
  const tx = {
    insert: () => ({ values: () => ({
      onConflictDoNothing: () => undefined,
      returning: () => [{ id: 'new-attempt' }],
    }) }),
    select: () => ({
      from: (table: unknown) => ({ where: (where: SQL) => table === reviewState ? { for: () => [state] } : matchesOwner(where) ? [log] : [] }),
    }),
    update: vi.fn((table: unknown) => ({
      set: (patch: Partial<ReviewState> | Partial<ReviewLog>) => ({
        where: () => Object.assign(table === reviewLog ? log : state, patch),
      }),
    })),
    delete: vi.fn(() => ({ where: deleteWhere })),
  };
  getTopics.mockResolvedValue([{ id: grammarId, exercises }]);
  getDb.mockReturnValue({
    select: () => ({ from: () => ({ where: (where: SQL) => matchesOwner(where) ? [{ grammarId }] : [] }) }),
    transaction: (run: (connection: typeof tx) => Promise<unknown>) => run(tx),
  });

  return { tx, state, log, deleteWhere, exercises };
};

const final: AttemptSubmission = { requestId: 'final', step: 4, answer: { type: 'choice', index: 1 } };

describe('серверная попытка урока', () => {
  it.each([[0, 'again', false], [3, 'again', false], [4, 'hard', false], [5, 'good', true]] as const)(
    'после пяти ответов сохраняет результат %i из 5 с оценкой %s',
    async (correctCount, grade, passed) => {
      const { tx, state, log } = await setup('lesson');
      if (!log.attempt) {
        throw new Error('Ожидалась попытка урока');
      }
      Object.assign(log.attempt, { queue: [0, 1, 2, 3, 4], firstAttempt: {}, step: 0 });

      for (let step = 0; step < 5; step += 1) {
        const correct = step < correctCount;
        const input = { requestId: `answer-${String(step)}`, step, answer: { type: 'choice', index: Number(correct) } } satisfies AttemptSubmission;
        const answer = await submitAttemptAnswer(log.userId, log.id, input);
        expect(answer.feedback.correct).toBe(correct);
        if (step < 4) {
          expect(answer.next).toMatchObject({ step: step + 1, solved: step + 1 });
          expect(answer.result).toBeNull();
        } else {
          expect(answer.next).toBeNull();
          expect(answer.result).toMatchObject({ total: 5, firstTryCorrect: correctCount, grade, passed });
          expect(log.completedAt).toBeInstanceOf(Date);
        }
        if (step === 0 || step === 4) {
          const updates = tx.update.mock.calls.length;
          expect(await submitAttemptAnswer(log.userId, log.id, input)).toEqual(answer);
          expect(tx.update).toHaveBeenCalledTimes(updates);
        }
      }

      expect(state.card).toMatchObject({ cardId: log.id, reps: 1 });
      expect(Boolean(state.passedAt)).toBe(passed);
      expect(state.dueAt?.getTime()).toBeGreaterThan(log.completedAt?.getTime() ?? Infinity);
      expect(state.reviewRevision).toBe(1);
      expect(log.fsrsRating).toBe(grade);
      expect(state.theoryCompletedAt).not.toBeNull();
    },
  );

  it('требует начать заново попытку со старой версией правил, не меняя прогресс', async () => {
    const { state, log, deleteWhere, exercises, tx } = await setup('lesson');
    if (!log.attempt) {
      throw new Error('Ожидалась активная попытка');
    }
    log.attempt.contentVersion = createHash('sha256').update(JSON.stringify({ exercises, answerPolicy: 'single-answer-v1' })).digest('hex');
    await expect(submitAttemptAnswer(log.userId, log.id, final)).rejects.toMatchObject({ code: 'content-changed' });

    const replacement = await startAttempt(state.userId, { id: state.grammarId, exercises }, { mode: 'lesson', generation: 0 });
    expect(replacement).toMatchObject({ created: true, turn: { attemptId: 'new-attempt', step: 0, solved: 0 } });
    expect(deleteWhere).toHaveBeenCalledOnce();
    expect(tx.update).not.toHaveBeenCalled();
    expect(state).toMatchObject({ passedAt: null, card: null, dueAt: null });
  });
});

it.each([[0, [0, 1]], [0.9, [1, 0]]] as const)('выдаёт обе перестановки двух слов при перемешивании (%s)', async (value, expected) => {
  const { state } = await setup('manual');
  const exercises: Exercise[] = Array.from({ length: 6 }, () => ({
    type: 'reorder', words: ['本', 'です'], translation: 'Это книга.',
  }));
  const random = vi.spyOn(Math, 'random').mockReturnValue(value);
  try {
    const { turn } = await startAttempt(state.userId, { id: state.grammarId, exercises }, { mode: 'manual', generation: 0 });
    expect(turn.reorderOrder).toEqual(expected);
  } finally {
    random.mockRestore();
  }
});

describe('серверная попытка повторения', () => {
  it('не читает и не изменяет попытку с чужим идентификатором пользователя', async () => {
    const { tx, log, state } = await setup();
    await expect(submitAttemptAnswer('other-user', log.id, final)).rejects.toMatchObject({ code: 'not-found' });
    await expect(markReviewRuleViewed('other-user', log.id)).rejects.toMatchObject({ code: 'not-found' });
    expect(tx.update).not.toHaveBeenCalled();
    expect(state.reviewRevision).toBe(1);
  });

  it('осваивает тему через повторение на 5/5 и возвращает сохранённый результат при повторе запроса', async () => {
    const { tx, state, log, exercises } = await setup();
    state.passedAt = null;
    const point = { id: log.grammarId, exercises };
    const appointment = { mode: 'review', generation: 0, reviewRevision: 1 } as const;
    expect(await startAttempt(log.userId, point, appointment)).toMatchObject({ created: false, turn: { attemptId: log.id, step: 4 } });
    const hint = await markReviewRuleViewed(log.userId, log.id);
    expect(hint.ruleViewed).toBe(true);
    expect(hint.theory).not.toHaveProperty('exercises');

    const saved = await submitAttemptAnswer(log.userId, log.id, final);
    expect(saved.result).toMatchObject({ grade: 'good', passed: true });
    expect(log.fsrsRating).toBe('good');
    expect(state.passedAt).toEqual(log.completedAt);
    expect(state.card).toMatchObject({ cardId: 'card', reps: 2 });
    expect(state.reviewRevision).toBe(2);

    tx.update.mockClear();
    expect(await submitAttemptAnswer(log.userId, log.id, final)).toEqual(saved);
    expect(tx.update).not.toHaveBeenCalled();
    await expect(startAttempt(log.userId, point, appointment)).rejects.toMatchObject({ code: 'state-changed' });
    await expect(submitAttemptAnswer(log.userId, log.id, { ...final, step: 5 })).rejects.toMatchObject({ code: 'step-changed' });
  });

  it('применяет Hard в повторении на 4/5, сохраняет освоение и не обновляет FSRS при повторной отправке', async () => {
    const { state, log, tx } = await setup();
    const previous = structuredClone(state);
    const wrong = await submitAttemptAnswer(log.userId, log.id, { ...final, requestId: 'wrong', answer: { type: 'choice', index: 0 } });
    expect(wrong.feedback.correct).toBe(false);
    expect(wrong.next).toBeNull();
    expect(wrong.result).toMatchObject({ firstTryCorrect: 4, grade: 'hard', passed: false });
    expect(log.fsrsRating).toBe('hard');
    expect(state.reviewRevision).toBe(2);
    expect(state.passedAt).toEqual(previous.passedAt);
    expect(state.dueAt).not.toEqual(previous.dueAt);
    const updates = tx.update.mock.calls.length;
    expect(await submitAttemptAnswer(log.userId, log.id, { ...final, requestId: 'wrong', answer: { type: 'choice', index: 0 } })).toEqual(wrong);
    expect(tx.update).toHaveBeenCalledTimes(updates);
  });
});

describe('ручная попытка и сброс темы', () => {
  it('записывает ручную попытку в историю без записи в состояние FSRS и статус изучения', async () => {
    const { tx, state, log } = await setup('manual');
    const prior = structuredClone(state);
    if (!log.attempt) {
      throw new Error('Ожидалась ручная попытка');
    }
    log.attempt.firstAttempt[0] = false;
    const saved = await submitAttemptAnswer(log.userId, log.id, { ...final, answer: { type: 'choice', index: 0 } });

    expect(saved.next).toBeNull();
    expect(log.completedAt).toBeInstanceOf(Date);
    expect(log.result).toEqual(saved.result);
    expect(saved.result).toMatchObject({ grade: 'again', passed: false });
    expect(log).toMatchObject({ mode: 'manual', fsrsRating: null, dueBefore: null, dueAfter: null });
    expect(state).toEqual(prior);
    expect(tx.update).not.toHaveBeenCalledWith(reviewState);
  });

  it('сохраняет завершённую историю и отклоняет повтор результата после сброса', async () => {
    const { tx, state, log, deleteWhere } = await setup('manual');
    const saved = await submitAttemptAnswer(log.userId, log.id, final);
    await resetProgress(log.userId, log.grammarId, log.generation);

    expect(deleteWhere).toHaveBeenCalledTimes(1);
    const condition = deleteWhere.mock.lastCall?.[0];
    if (!condition) {
      throw new Error('Ожидался фильтр для удаления активной попытки');
    }
    const { sql, params } = new PgDialect().sqlToQuery(condition);
    expect(sql).toContain('"review_log"."completed_at" is null');
    expect(params).toEqual([log.userId, log.grammarId]);
    expect(log.result).toEqual(saved.result);
    expect(state).toMatchObject({ generation: 1, theoryCompletedAt: null, passedAt: null, dueAt: null, card: null });

    tx.update.mockClear();
    await resetProgress(log.userId, log.grammarId, log.generation);
    await expect(submitAttemptAnswer(log.userId, log.id, final)).rejects.toMatchObject({ code: 'state-changed' });
    expect(tx.update).not.toHaveBeenCalled();
  });

  it('убирает тему из очереди и отклоняет ответ из незавершённой попытки прежнего поколения', async () => {
    const { tx, state, log } = await setup();
    await resetProgress(log.userId, log.grammarId, log.generation);
    const progress = summarizeProgress([{ ...state, hasCard: state.card !== null }], [{
      id: log.grammarId, title: 'Тема', summary: 'Описание', level: 'n5', register: 'neutral', status: 'reviewed',
    }], new Date());
    expect(progress.counts).toEqual({ learned: 0, due: 0, inProgress: 0 });
    expect(progress.dueTopics).toEqual([]);

    tx.update.mockClear();
    await expect(submitAttemptAnswer(log.userId, log.id, final)).rejects.toMatchObject({ code: 'not-found' });
    expect(tx.update).not.toHaveBeenCalled();
  });
});
