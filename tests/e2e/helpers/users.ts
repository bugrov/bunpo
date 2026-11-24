import { Pool } from '@neondatabase/serverless';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/neon-serverless';
import { requireTestDatabaseUrl } from '../../../config/testDatabase';
import { users } from '../../../server/db/schema';

// Тестовые пользователи получают почту вида e2e-<случайное>@example.test, чтобы их было легко отличить и удалить.
export const uniqueEmail = (): string => {
  return `e2e-${crypto.randomUUID()}@example.test`;
};

export const deleteUserByEmail = async (email: string): Promise<void> => {
  const pool = new Pool({ connectionString: requireTestDatabaseUrl() });

  try {
    await drizzle(pool).delete(users).where(eq(users.email, email));
  } finally {
    await pool.end();
  }
};
