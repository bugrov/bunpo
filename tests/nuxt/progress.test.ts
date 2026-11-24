import { describe, expect, it } from 'vitest';
import { progressAfterAttempt, summarizeProgress } from '../../server/utils/progress';
import type { ReviewState } from '../../server/types';
import type { GrammarSummary, LessonResult } from '../../shared/types';

const now = new Date('2026-11-23T12:00:00Z');
const topic = (id: string): GrammarSummary => ({
  id,
  level: 'n5',
  register: 'neutral',
  status: 'reviewed',
  title: id,
  summary: id,
});

const state: ReviewState = {
  userId: 'user',
  grammarId: 'n5-topic',
  generation: 0,
  reviewRevision: 0,
  theoryCompletedAt: new Date('2026-11-23T11:00:00Z'),
  passedAt: null,
  dueAt: null,
  card: null,
};

const passed: LessonResult = {
  total: 5,
  firstTryCorrect: 5,
  mistakes: 0,
  accuracy: 1,
  passed: true,
  grade: 'good',
};

const failed: LessonResult = { ...passed, firstTryCorrect: 0, mistakes: 5, accuracy: 0, passed: false, grade: 'again' };

describe('прогресс темы', () => {
  it.each(['lesson', 'review'] as const)('после 0/5 доводит тему до освоения через %s и сохраняет ID карточки', async (mode) => {
    const first = await progressAfterAttempt(state, 'lesson', failed, 'first', now);
    if (!first) {
      throw new Error('Ожидалась карточка после 0/5');
    }
    expect(first).toMatchObject({
      passedAt: null,
      reviewRevision: 1,
      card: { version: 1, cardId: 'first', reps: 1, lastReviewAt: now.toISOString() },
    });
    expect(first.dueAt.getTime()).toBeGreaterThan(now.getTime());

    const next = new Date(first.dueAt.getTime() - (mode === 'lesson' ? 1 : 0));
    const catalog = [topic(state.grammarId)];
    const scheduled = { ...state, ...first };
    const summary = summarizeProgress([{ ...scheduled, hasCard: true }], catalog, next);
    expect(summary.counts).toEqual({ learned: 0, inProgress: 1, due: mode === 'review' ? 1 : 0 });
    const second = await progressAfterAttempt(scheduled, mode, passed, 'second', next);
    expect(second).toMatchObject({ passedAt: next, reviewRevision: 2, card: { cardId: 'first', reps: 2 } });
    expect(second?.dueAt.getTime()).toBeGreaterThan(first.dueAt.getTime());
  });

  it('восстанавливает карточку из JSONB и пересчитывает срок без потери даты прохождения', async () => {
    const first = await progressAfterAttempt(state, 'lesson', passed, 'first', now);
    if (!first) {
      throw new Error('Ожидалась новая карточка');
    }

    const direct = await progressAfterAttempt({ ...state, ...first }, 'review', failed, 'next', first.dueAt);
    const stored = { ...state, ...first, card: JSON.parse(JSON.stringify(first.card)) as ReviewState['card'] };
    const restored = await progressAfterAttempt(stored, 'review', failed, 'next', first.dueAt);

    expect(restored).toEqual(direct);
    expect(restored).toMatchObject({ passedAt: now, reviewRevision: 2, card: { cardId: 'first', reps: 2 } });
    expect(restored?.dueAt.getTime()).toBeGreaterThan(first.dueAt.getTime());
  });

  it('сохраняет прогресс и расписание при ручном перепрохождении', async () => {
    const first = await progressAfterAttempt(state, 'lesson', passed, 'first', now);
    expect(first).not.toBeNull();
    expect(await progressAfterAttempt({ ...state, ...first }, 'manual', passed, 'manual', now)).toBeNull();
  });
});

describe('сводка прогресса', () => {
  it('считает сроки по серверному времени и выбирает ближайшую будущую карточку из доступных тем', () => {
    const topics = ['n5-c', 'n5-b', 'n5-old', 'n5-future', 'n5-later', 'n5-without-card'].map(topic);
    const row = { ...state, hasCard: true };
    const future = new Date(now.getTime() + 2);
    const rows = [
      { ...row, grammarId: 'n5-c', passedAt: now, dueAt: now },
      { ...row, grammarId: 'n5-b', dueAt: now },
      { ...row, grammarId: 'n5-old', passedAt: now, dueAt: new Date(now.getTime() - 1) },
      { ...row, grammarId: 'n5-later', passedAt: now, dueAt: new Date(now.getTime() + 3) },
      { ...row, grammarId: 'n5-future', dueAt: future },
      { ...row, grammarId: 'n5-without-card', hasCard: false, dueAt: new Date(now.getTime() + 1) },
      { ...row, grammarId: 'n5-removed', dueAt: new Date(now.getTime() + 1) },
    ];
    const progress = summarizeProgress(rows, topics, now);

    expect(progress.counts).toEqual({ learned: 3, inProgress: 3, due: 3 });
    expect(progress.dueTopics.map(({ topic }) => topic.id)).toEqual(['n5-old', 'n5-b', 'n5-c']);
    expect(progress.nextReview).toEqual({ topic: topic('n5-future'), dueAt: future });
    expect(progress.topics['n5-future']).toMatchObject({ due: false, passedAt: null });
    expect(progress.topics).not.toHaveProperty('n5-removed');
  });
});
