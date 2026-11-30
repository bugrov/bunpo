import { isNotNull, isNull } from 'drizzle-orm';
import { boolean, index, integer, jsonb, pgEnum, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import type { LessonGrade, LessonResult } from '../../shared/types';
import type { FsrsCardState, ReviewAttemptState, ReviewLastAnswer } from '../types';

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  // Почта хранится в нижнем регистре (нормализуется zod-схемой), уникальность гарантирует индекс.
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  displayName: text('display_name').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const grammarFavorites = pgTable(
  'grammar_favorites',
  {
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    grammarId: text('grammar_id').notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.grammarId] })],
);

export const reviewState = pgTable(
  'review_state',
  {
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    grammarId: text('grammar_id').notNull(),
    theoryCompletedAt: timestamp('theory_completed_at', { withTimezone: true }),
    passedAt: timestamp('passed_at', { withTimezone: true }),
    generation: integer('generation').notNull().default(0),
    reviewRevision: integer('review_revision').notNull().default(0),
    card: jsonb('card').$type<FsrsCardState>(),
    dueAt: timestamp('due_at', { withTimezone: true }),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.grammarId] }),
    index('review_state_due_idx').on(table.userId, table.dueAt, table.grammarId).where(isNotNull(table.dueAt)),
  ],
);

export const reviewMode = pgEnum('review_mode', ['lesson', 'review', 'manual']);

export const reviewLog = pgTable(
  'review_log',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    grammarId: text('grammar_id').notNull(),
    generation: integer('generation').notNull(),
    mode: reviewMode('mode').notNull(),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    attempt: jsonb('attempt').$type<ReviewAttemptState>(),
    ruleViewed: boolean('rule_viewed').notNull().default(false),
    lastAnswer: jsonb('last_answer').$type<ReviewLastAnswer>(),
    result: jsonb('result').$type<LessonResult>(),
    fsrsRating: text('fsrs_rating').$type<LessonGrade>(),
    dueBefore: timestamp('due_before', { withTimezone: true }),
    dueAfter: timestamp('due_after', { withTimezone: true }),
  },
  (table) => [
    index('review_log_user_topic_idx').on(table.userId, table.grammarId),
    uniqueIndex('review_log_active_unique').on(table.userId, table.grammarId, table.mode).where(isNull(table.completedAt)),
  ],
);
