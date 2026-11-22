import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const apiDir = join(import.meta.dirname, '../../server/api');

const listFiles = (dir: string): string[] => {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);

    return entry.isDirectory() ? listFiles(path) : [path];
  });
};

const files = listFiles(apiDir).map((path) => relative(apiDir, path).replaceAll('\\', '/'));
const source = (file: string): string => readFileSync(join(apiDir, file), 'utf-8');

// Эндпоинты без требования сессии. Любой новый эндпоинт, которого здесь нет, обязан вызывать requireUserSession.
const PUBLIC_ENDPOINTS = ['auth/register.post.ts', 'auth/login.post.ts'];

describe('защита API', () => {
  it('в списке публичных нет несуществующих файлов', () => {
    for (const file of PUBLIC_ENDPOINTS) {
      expect(files, `${file} указан как публичный, но файла нет`).toContain(file);
    }
  });

  it('каждый не публичный эндпоинт вызывает requireUserSession', () => {
    for (const file of files.filter((item) => !PUBLIC_ENDPOINTS.includes(item))) {
      expect(source(file), `${file} должен вызывать requireUserSession(event)`).toContain('requireUserSession(');
    }
  });

  it('тело мутирующих запросов читается только как JSON через readValidatedJsonBody', () => {
    const mutating = files.filter((file) => /\.(post|put|patch|delete)\.ts$/.test(file));

    for (const file of mutating) {
      expect(source(file), `${file}: нужен readValidatedJsonBody (защита от CSRF через form-запросы)`).not.toMatch(
        /readBody\(|readValidatedBody\(|readFormData\(|readMultipartFormData\(/,
      );
    }
  });

  it('эндпоинты не кэшируют готовые ответы общим кэшем', () => {
    for (const file of files) {
      expect(source(file), `${file} не должен кэшироваться общим кэшем`).not.toContain('defineCachedEventHandler(');
    }
  });
});
