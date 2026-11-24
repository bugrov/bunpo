import { DefaultScheduler, Rating, stateSchema } from 'ts-fsrs';
import type { LessonGrade } from '../../shared/types';
import type { ScheduledCard } from '../types';

const scheduler = DefaultScheduler({ version: 'FSRS-7', desiredRetention: 0.9, enableFuzz: false });
const ratings = { good: Rating.Good, hard: Rating.Hard, again: Rating.Again } as const;

export const scheduleReview = async (cardId: string, grade: LessonGrade, now: Date, previous?: ScheduledCard): Promise<ScheduledCard> => {
  const fsrs = await scheduler;
  const card = previous
    ? {
        ...previous.card,
        state: stateSchema.parse(previous.card.state),
        dueAt: previous.dueAt,
        lastReviewAt: previous.card.lastReviewAt === null ? null : new Date(previous.card.lastReviewAt),
      }
    : fsrs.newCard({ cardId, now });
  const { card: { dueAt, lastReviewAt, ...memory } } = fsrs.review({ card, grade: ratings[grade], now });

  return { dueAt, card: { ...memory, cardId, version: 1, lastReviewAt: lastReviewAt?.toISOString() ?? null } };
};
