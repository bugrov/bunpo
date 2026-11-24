import { isSQLWrapper } from 'drizzle-orm';
import { getTableConfig, PgDialect } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';
import { reviewLog, reviewState, users } from '../../server/db/schema';

describe('схема прогресса и повторений', () => {
  it('хранит одно состояние темы на пользователя и индексирует срок повторения', () => {
    const table = getTableConfig(reviewState);

    expect(table.primaryKeys.map((key) => key.columns.map((column) => column.name))).toEqual([['user_id', 'grammar_id']]);
    expect(table.indexes.find((index) => index.config.name === 'review_state_due_idx')?.config.columns).toMatchObject([
      { name: 'user_id' },
      { name: 'due_at' },
      { name: 'grammar_id' },
    ]);
    expect(reviewState.dueAt.getSQLType()).toBe('timestamp with time zone');
    expect(reviewState.dueAt.notNull).toBe(false);
    expect(reviewState.card.getSQLType()).toBe('jsonb');
  });

  it('ограничивает активные попытки, сохраняя возможность записать историю завершённых', () => {
    const index = getTableConfig(reviewLog).indexes.find((item) => item.config.name === 'review_log_active_unique');
    const where = index?.config.where;

    expect(index?.config.unique).toBe(true);
    expect(index?.config.columns).toMatchObject([{ name: 'user_id' }, { name: 'grammar_id' }, { name: 'mode' }]);
    expect(isSQLWrapper(where) && new PgDialect().sqlToQuery(where.getSQL()).sql).toBe('"review_log"."completed_at" is null');
  });

  it('связывает обе таблицы с владельцем и удаляет его строки вместе с аккаунтом', () => {
    for (const table of [reviewState, reviewLog]) {
      const [owner] = getTableConfig(table).foreignKeys;

      expect(owner?.reference()).toMatchObject({ columns: [table.userId], foreignTable: users, foreignColumns: [users.id] });
      expect(owner?.onDelete).toBe('cascade');
    }
  });
});
