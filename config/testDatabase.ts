import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { parseIntoClientConfig } from '@neondatabase/serverless';
import { parse as parseDotenv } from 'dotenv';

const applicationEnvFile = new URL('../.env', import.meta.url);
const connectionKeys = ['NITRO_DATABASE_URL', 'NUXT_DATABASE_URL', 'DATABASE_URL_UNPOOLED'] as const;

const readApplicationEnv = () => existsSync(applicationEnvFile) ? readFileSync(applicationEnvFile, 'utf8') : '';

export const databaseHostname = (url: string) => {
  const uri = URL.parse(url);
  if (!uri?.hostname || !['postgres:', 'postgresql:'].includes(uri.protocol) || url.includes('$')) {
    throw new Error('Не удалось однозначно определить endpoint PostgreSQL');
  }
  try {
    const { host, options } = parseIntoClientConfig(url);
    const socket = host ? URL.parse(`wss://${host}`) : null;
    if (socket && !socket.username && !socket.password && socket.pathname === '/'
      && !socket.search && !socket.hash && !options?.includes('endpoint=')) {
      return socket.hostname.replace(/\.$/, '');
    }
  } catch {
    // Сообщение парсера может включать строку подключения.
  }
  throw new Error('Не удалось однозначно определить endpoint PostgreSQL');
};

const endpoint = (url: string) => databaseHostname(url).replace(/-pooler(?=\.)/, '');

export const requireTestDatabaseUrl = (env = process.env, applicationEnv?: string) => {
  if (env.BUNPO_RUN_DB_TESTS !== '1') {
    throw new Error('Для работы с подтверждённой тестовой веткой задайте BUNPO_RUN_DB_TESTS=1');
  }
  const url = env.BUNPO_TEST_DATABASE_URL?.trim();
  if (!url) {
    throw new Error('Задайте BUNPO_TEST_DATABASE_URL для отдельной тестовой ветки');
  }
  const connection = URL.parse(url);
  if (!connection?.hostname || !['postgres:', 'postgresql:'].includes(connection.protocol)
    || ['host', 'hostaddr', 'options'].some((key) => connection.searchParams.has(key))) {
    throw new Error('BUNPO_TEST_DATABASE_URL должна содержать прямой адрес PostgreSQL или адрес его pooler');
  }
  const testEndpoint = endpoint(url);
  const dotenv = applicationEnv ?? readApplicationEnv();
  // Nuxt читает dotenv, а штатная миграция Drizzle использует парсер Node.
  for (const source of [env, parseDotenv(dotenv), parseEnv(dotenv)]) {
    if (source.PGOPTIONS?.trim()) {
      throw new Error('Для тестового подключения PostgreSQL очистите PGOPTIONS');
    }
    for (const key of connectionKeys) {
      const known = source[key]?.trim();
      if (known && endpoint(known) === testEndpoint) {
        throw new Error('Тестовый endpoint совпадает с endpoint базы приложения');
      }
    }
  }

  return url;
};
