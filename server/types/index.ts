import type { NeonDatabase } from 'drizzle-orm/neon-serverless';
import type { AttemptFeedback, Exercise, GrammarSummary, LessonResult, LessonSession } from '../../shared/types';
import type * as schema from '../db/schema';

export type User = typeof schema.users.$inferSelect;
export type NewUser = typeof schema.users.$inferInsert;
export type ReviewState = typeof schema.reviewState.$inferSelect;
export type ReviewLog = typeof schema.reviewLog.$inferSelect;
export type ProgressTransaction = Parameters<Parameters<NeonDatabase<typeof schema>['transaction']>[0]>[0];

export interface GrammarCatalogSnapshot {
  topics: readonly GrammarSummary[];
  positionById: ReadonlyMap<string, number>;
}

export type ProgressRow = Pick<ReviewState, 'grammarId' | 'generation' | 'theoryCompletedAt' | 'passedAt' | 'dueAt' | 'reviewRevision'> & { hasCard: boolean };
export type TopicProgress = Omit<ProgressRow, 'grammarId' | 'reviewRevision' | 'hasCard'> & { due: boolean };
export type DueTopic = Pick<ProgressRow, 'generation' | 'reviewRevision'> & { dueAt: Date; topic: GrammarSummary };

// Формат хранения FSRS-7. Срок dueAt хранится отдельно в колонке для очереди.
export interface FsrsCardState {
  version: 1;
  cardId: string;
  state: number;
  scheduleStatus: 'new' | 'learning' | 'review';
  stability: number;
  stabilityFast: number;
  difficulty: number;
  lastReviewAt: string | null;
  reps: number;
  lapses: number;
  learningStep: number;
  scheduledDays: number;
}

export interface ScheduledCard {
  card: FsrsCardState;
  dueAt: Date;
}

export interface ReviewAttemptState {
  contentVersion: string;
  exerciseIndexes: number[];
  reorderOrders: Record<number, number[]>;
  queue: number[];
  firstAttempt: LessonSession['firstAttempt'];
  step: number;
  reviewRevision?: number;
}

export interface ReviewLastAnswer {
  requestId: string;
  requestHash: string;
  step: number;
  feedback: AttemptFeedback;
}

export interface AttemptTurn {
  attemptId: string;
  step: number;
  total: number;
  solved: number;
  exercise: Exercise;
  reorderOrder: number[] | undefined;
}

export interface AttemptAnswer {
  feedback: ReviewLastAnswer['feedback'];
  next: AttemptTurn | null;
  result: LessonResult | null;
  dueAt: Date | null;
}
