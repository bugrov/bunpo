import { createHash } from 'node:crypto';
import { and, eq, isNull } from 'drizzle-orm';
import type { AttemptStart, AttemptSubmission, Exercise, GrammarPoint, LessonSession } from '../../shared/types';
import { checkExercise, describeCorrectAnswer } from '../../shared/utils/answer';
import { answerCurrent, currentExercise, getResult, isFinished, LESSON_SIZE, pickExercises } from '../../shared/utils/lessonSession';
import { shuffle } from '../../shared/utils/random';
import { reviewLog, reviewState } from '../db/schema';
import type { AttemptAnswer, AttemptTurn, ProgressTransaction, ReviewAttemptState, ReviewLog, ReviewState } from '../types';
import { useDb } from './db';
import { loadGrammarPoints } from './grammar';
import { lockProgress, progressAfterAttempt, ProgressError } from './progress';

const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const attemptContentVersion = (exercises: readonly Exercise[]) => digest({ exercises, answerPolicy: 'single-answer-v2' });
const attemptOwner = (userId: string, attemptId: string) => and(eq(reviewLog.userId, userId), eq(reviewLog.id, attemptId));

const eligibleForReview = (state: ReviewState, revision: number | undefined, now: Date) =>
  state.card !== null && state.dueAt !== null && state.dueAt <= now && state.reviewRevision === revision;

const initializeAttempt = (exercises: readonly Exercise[], contentVersion: string, input: AttemptStart): ReviewAttemptState => {
  const picked = pickExercises(exercises, LESSON_SIZE);
  if (picked.length !== LESSON_SIZE) {
    throw new Error('Недостаточно упражнений для попытки');
  }

  const order: ReviewAttemptState['reorderOrders'] = {};
  for (const [index, exercise] of picked.entries()) {
    if (exercise.type === 'reorder') {
      order[index] = shuffle(exercise.words.map((_, position) => position));
    }
  }

  return {
    contentVersion,
    exerciseIndexes: picked.map((exercise) => exercises.indexOf(exercise)),
    reorderOrders: order,
    queue: picked.map((_, index) => index),
    firstAttempt: {},
    step: 0,
    ...(input.mode === 'review' ? { reviewRevision: input.reviewRevision } : {}),
  };
};

const restoreSession = (attempt: ReviewAttemptState, exercises: readonly Exercise[]): LessonSession => ({
  total: attempt.exerciseIndexes.length,
  firstAttempt: attempt.firstAttempt,
  queue: attempt.queue.map((index) => {
    const poolIndex = attempt.exerciseIndexes[index];
    const exercise = poolIndex === undefined ? undefined : exercises[poolIndex];
    if (!exercise) {
      throw new Error('Назначенное упражнение отсутствует в наборе');
    }

    return { index, exercise };
  }),
});

const getTurn = (attemptId: string, attempt: ReviewAttemptState, session: LessonSession): AttemptTurn => {
  const current = currentExercise(session);
  if (!current) {
    throw new Error('В активной попытке нет текущего упражнения');
  }

  return {
    attemptId,
    exercise: current.exercise,
    step: attempt.step,
    total: session.total,
    solved: session.total - session.queue.length,
    reorderOrder: attempt.reorderOrders[current.index],
  };
};

export const startAttempt = (userId: string, point: Pick<GrammarPoint, 'id' | 'exercises'>, input: AttemptStart) => {
  const contentVersion = attemptContentVersion(point.exercises);

  return useDb().transaction(async (tx) => {
    const state = await lockProgress(tx, userId, point.id);
    const now = new Date();
    const allowed = input.mode === 'review'
      ? eligibleForReview(state, input.reviewRevision, now)
      : input.mode === 'lesson'
        ? state.theoryCompletedAt !== null && state.passedAt === null
        : state.passedAt !== null;
    if (state.generation !== input.generation || !allowed) {
      throw new ProgressError('state-changed');
    }

    const [active] = await tx.select().from(reviewLog).where(and(
      eq(reviewLog.userId, userId),
      eq(reviewLog.grammarId, point.id),
      eq(reviewLog.mode, input.mode),
      isNull(reviewLog.completedAt),
    ));
    if (active) {
      const attempt = active.attempt;
      if (attempt?.contentVersion === contentVersion && active.generation === input.generation
        && (input.mode !== 'review' || attempt.reviewRevision === input.reviewRevision)) {
        return { created: false, turn: getTurn(active.id, attempt, restoreSession(attempt, point.exercises)) };
      }
      await tx.delete(reviewLog).where(attemptOwner(userId, active.id));
    }

    const attempt = initializeAttempt(point.exercises, contentVersion, input);
    const [created] = await tx.insert(reviewLog).values({
      userId,
      grammarId: point.id,
      mode: input.mode,
      generation: state.generation,
      attempt,
    }).returning({ id: reviewLog.id });
    if (!created) {
      throw new Error('Созданная попытка не найдена');
    }

    return { created: true, turn: getTurn(created.id, attempt, restoreSession(attempt, point.exercises)) };
  });
};

const withAttemptLock = async <T>(
  userId: string,
  attemptId: string,
  action: (tx: ProgressTransaction, state: ReviewState, log: ReviewLog, point: GrammarPoint) => Promise<T>,
) => {
  const db = useDb();
  const owner = attemptOwner(userId, attemptId);
  const [reference] = await db.select({ grammarId: reviewLog.grammarId }).from(reviewLog).where(owner);
  if (!reference) {
    throw new ProgressError('not-found');
  }
  const point = (await loadGrammarPoints()).find(({ id }) => id === reference.grammarId);
  if (!point) {
    throw new ProgressError('not-found');
  }

  return db.transaction(async (tx) => {
    const state = await lockProgress(tx, userId, point.id);
    const [log] = await tx.select().from(reviewLog).where(owner);
    if (!log) {
      throw new ProgressError('not-found');
    }
    if (state.generation !== log.generation) {
      throw new ProgressError('state-changed');
    }

    return action(tx, state, log, point);
  });
};

const requireActiveAttempt = (state: ReviewState, log: ReviewLog, exercises: readonly Exercise[], now: Date) => {
  if (log.completedAt || !log.attempt) {
    throw new ProgressError('state-changed');
  }
  if (log.mode === 'review' && !eligibleForReview(state, log.attempt.reviewRevision, now)) {
    throw new ProgressError('state-changed');
  }
  if (log.attempt.contentVersion !== attemptContentVersion(exercises)) {
    throw new ProgressError('content-changed');
  }

  return log.attempt;
};

export const markReviewRuleViewed = (userId: string, attemptId: string) => withAttemptLock(userId, attemptId, async (tx, state, log, point) => {
  if (log.mode !== 'review') {
    throw new ProgressError('state-changed');
  }
  requireActiveAttempt(state, log, point.exercises, new Date());
  if (!log.ruleViewed) {
    await tx.update(reviewLog).set({ ruleViewed: true }).where(attemptOwner(userId, attemptId));
  }

  const { exercises: _exercises, ...theory } = point;

  return { ruleViewed: true as const, theory };
});

export const submitAttemptAnswer = (userId: string, attemptId: string, submission: AttemptSubmission) =>
  withAttemptLock(userId, attemptId, async (tx, state, log, point): Promise<AttemptAnswer> => {
    const now = new Date();
    const requestHash = digest(submission.answer);
    const last = log.lastAnswer;
    const repeat = last?.requestId === submission.requestId;
    if (repeat && (last.step !== submission.step || last.requestHash !== requestHash)) {
      throw new ProgressError('step-changed');
    }
    if (repeat && log.result) {
      return { feedback: last.feedback, next: null, result: log.result, dueAt: log.dueAfter };
    }

    const attempt = requireActiveAttempt(state, log, point.exercises, now);
    const session = restoreSession(attempt, point.exercises);
    if (repeat) {
      return { feedback: last.feedback, next: getTurn(attemptId, attempt, session), result: null, dueAt: null };
    }
    if (attempt.step !== submission.step) {
      throw new ProgressError('step-changed');
    }

    const exercise = currentExercise(session)?.exercise;
    if (exercise?.type !== submission.answer.type) {
      throw new ProgressError('invalid-answer');
    }
    const correct = checkExercise(exercise, submission.answer);
    const feedback = {
      correct,
      correctAnswer: describeCorrectAnswer(exercise),
      ...(exercise.type === 'choice' ? { correctOptionIndex: exercise.answerIndex } : {}),
    };
    const lastAnswer = { requestId: submission.requestId, requestHash, step: submission.step, feedback };
    const answered = answerCurrent(session, correct);
    const owner = attemptOwner(userId, attemptId);
    if (!isFinished(answered)) {
      const nextAttempt = {
        ...attempt,
        queue: answered.queue.map(({ index }) => index),
        firstAttempt: answered.firstAttempt,
        step: attempt.step + 1,
      };
      await tx.update(reviewLog).set({ attempt: nextAttempt, lastAnswer }).where(owner);

      return { feedback, next: getTurn(attemptId, nextAttempt, answered), result: null, dueAt: null };
    }

    const result = getResult(answered);
    const update = await progressAfterAttempt(state, log.mode, result, attemptId, now);
    const dueAt = update?.dueAt ?? null;
    await tx.update(reviewLog).set({
      attempt: null,
      lastAnswer,
      result,
      completedAt: now,
      fsrsRating: update ? result.grade : null,
      dueBefore: update ? state.dueAt : null,
      dueAfter: dueAt,
    }).where(owner);
    if (update) {
      await tx.update(reviewState).set(update).where(and(eq(reviewState.userId, userId), eq(reviewState.grammarId, point.id)));
    }

    return { feedback, next: null, result, dueAt };
  });
