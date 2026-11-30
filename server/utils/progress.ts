import { and, eq, isNull, sql } from 'drizzle-orm';
import type { CatalogTopicProgress, GrammarSummary, LessonResult, ProgressErrorCode } from '../../shared/types';
import { getStudyStatus } from '../../shared/utils/studyStatus';
import { reviewLog, reviewState } from '../db/schema';
import type { DueTopic, ProgressRow, ProgressTransaction, ReviewLog, ReviewState, TopicProgress } from '../types';
import { useDb } from './db';
import { scheduleReview } from './fsrs';

export class ProgressError extends Error {
  constructor(readonly code: ProgressErrorCode) {
    super(code);
  }
}

const stateOwner = (userId: string, grammarId: string) => and(eq(reviewState.userId, userId), eq(reviewState.grammarId, grammarId));

const getReviewTiming = ({ hasCard, dueAt }: Pick<ProgressRow, 'hasCard' | 'dueAt'>, now: Date) => ({
  dueAt: hasCard ? dueAt : null,
  due: hasCard && dueAt !== null && dueAt <= now,
});

export const toTopicProgress = (row: ProgressRow, now: Date): TopicProgress => ({
  generation: row.generation,
  theoryCompletedAt: row.theoryCompletedAt,
  passedAt: row.passedAt,
  ...getReviewTiming(row, now),
});

const compareReviews = (a: Pick<DueTopic, 'topic' | 'dueAt'>, b: Pick<DueTopic, 'topic' | 'dueAt'>) =>
  a.dueAt.getTime() - b.dueAt.getTime() || a.topic.id.localeCompare(b.topic.id);

export const summarizeProgress = (rows: readonly ProgressRow[], catalog: readonly GrammarSummary[], now: Date) => {
  const byId = new Map(catalog.map((topic) => [topic.id, topic]));
  const topics: Record<string, TopicProgress> = {};
  const dueTopics: DueTopic[] = [];
  let nextReview: Pick<DueTopic, 'topic' | 'dueAt'> | null = null;
  let learned = 0;
  let inProgress = 0;

  for (const row of rows) {
    const topic = byId.get(row.grammarId);
    if (!topic) {
      continue;
    }

    const progress = toTopicProgress(row, now);
    topics[row.grammarId] = progress;
    const status = getStudyStatus(progress);
    if (status === 'learned') {
      learned += 1;
    } else if (status === 'started') {
      inProgress += 1;
    }
    if (progress.dueAt) {
      const review = { topic, dueAt: progress.dueAt };
      if (progress.due) {
        dueTopics.push({ ...review, generation: row.generation, reviewRevision: row.reviewRevision });
      } else if (!nextReview || compareReviews(review, nextReview) < 0) {
        nextReview = review;
      }
    }
  }

  dueTopics.sort(compareReviews);

  return { topics, dueTopics, nextReview, counts: { learned, inProgress, due: dueTopics.length } };
};

export const getProgress = async (userId: string, catalog: readonly GrammarSummary[]) => {
  const rows = await useDb().select({
    grammarId: reviewState.grammarId,
    generation: reviewState.generation,
    theoryCompletedAt: reviewState.theoryCompletedAt,
    passedAt: reviewState.passedAt,
    dueAt: reviewState.dueAt,
    reviewRevision: reviewState.reviewRevision,
    hasCard: sql<boolean>`${reviewState.card} IS NOT NULL`,
  }).from(reviewState).where(eq(reviewState.userId, userId));

  return summarizeProgress(rows, catalog, new Date());
};

export const getCatalogProgress = async (userId: string): Promise<Map<string, CatalogTopicProgress>> => {
  const rows = await useDb().select({
    grammarId: reviewState.grammarId,
    theoryCompletedAt: reviewState.theoryCompletedAt,
    passedAt: reviewState.passedAt,
    dueAt: reviewState.dueAt,
    hasCard: sql<boolean>`${reviewState.card} IS NOT NULL`,
  }).from(reviewState).where(eq(reviewState.userId, userId));
  const now = new Date();

  return new Map(rows.map((row) => [row.grammarId, {
    theoryCompletedAt: row.theoryCompletedAt?.toISOString() ?? null,
    passedAt: row.passedAt?.toISOString() ?? null,
    due: getReviewTiming(row, now).due,
  }]));
};

export const lockProgress = async (tx: ProgressTransaction, userId: string, grammarId: string) => {
  // После конкурентного INSERT отдельный SELECT видит победившую строку в READ COMMITTED.
  await tx.insert(reviewState).values({ userId, grammarId }).onConflictDoNothing({ target: [reviewState.userId, reviewState.grammarId] });
  const [state] = await tx.select().from(reviewState).where(stateOwner(userId, grammarId)).for('update');
  if (!state) {
    throw new Error('Строка состояния темы отсутствует после инициализации');
  }

  return state;
};

export const completeTheory = (userId: string, grammarId: string, generation: number) => useDb().transaction(async (tx) => {
  const state = await lockProgress(tx, userId, grammarId);
  if (state.generation !== generation) {
    throw new ProgressError('state-changed');
  }

  const now = new Date();
  if (state.theoryCompletedAt) {
    return toTopicProgress({ ...state, hasCard: state.card !== null }, now);
  }

  await tx.update(reviewState).set({ theoryCompletedAt: now }).where(stateOwner(userId, grammarId));

  return toTopicProgress({ ...state, hasCard: state.card !== null, theoryCompletedAt: now }, now);
});

export const resetProgress = (userId: string, grammarId: string, generation: number) => useDb().transaction(async (tx) => {
  const state = await lockProgress(tx, userId, grammarId);
  const hasProgress = state.theoryCompletedAt !== null || state.passedAt !== null || state.card !== null || state.dueAt !== null;
  if (generation > state.generation || (generation < state.generation && hasProgress)) {
    throw new ProgressError('state-changed');
  }
  if (!hasProgress) {
    return;
  }

  await tx.delete(reviewLog).where(and(eq(reviewLog.userId, userId), eq(reviewLog.grammarId, grammarId), isNull(reviewLog.completedAt)));
  await tx.update(reviewState).set({
    generation: state.generation + 1,
    reviewRevision: state.reviewRevision + 1,
    theoryCompletedAt: null,
    passedAt: null,
    card: null,
    dueAt: null,
  }).where(stateOwner(userId, grammarId));
});

export const progressAfterAttempt = async (state: ReviewState, mode: ReviewLog['mode'], result: LessonResult, attemptId: string, now: Date) => {
  if (mode === 'manual' || (mode === 'lesson' && state.passedAt)) {
    return null;
  }

  const previous = state.card && state.dueAt ? { card: state.card, dueAt: state.dueAt } : undefined;
  if (mode === 'review' && !previous) {
    throw new ProgressError('state-changed');
  }

  const scheduled = await scheduleReview(previous?.card.cardId ?? attemptId, result.grade, now, previous);

  return {
    ...scheduled,
    passedAt: state.passedAt ?? (result.passed ? now : null),
    reviewRevision: state.reviewRevision + 1,
  };
};
