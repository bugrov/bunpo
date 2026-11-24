import { defineConfig } from 'drizzle-kit';
import { databaseHostname, requireTestDatabaseUrl } from './testDatabase';

const url = requireTestDatabaseUrl();
if (databaseHostname(url).split('.')[0]?.endsWith('-pooler')) {
  throw new Error('Для миграции тестовой ветки нужен прямой URL Neon');
}

export default defineConfig({
  dialect: 'postgresql',
  schema: './server/db/schema.ts',
  out: './drizzle',
  dbCredentials: { url },
});
