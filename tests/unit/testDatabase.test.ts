import { describe, expect, it } from 'vitest';
import { requireTestDatabaseUrl } from '../../config/testDatabase';
import playwrightConfig from '../../playwright.config';

const testUrl = 'postgresql://test:local-placeholder@ep-test.example.invalid/bunpo_test?sslmode=require';

describe('выбор базы для интеграционных тестов', () => {
  it('отключает оба варианта URL Nitro на обычном браузерном сервере', () => {
    expect(playwrightConfig).toMatchObject({
      grepInvert: /@db/,
      webServer: {
        env: { NITRO_DATABASE_URL: '', NUXT_DATABASE_URL: '', DATABASE_URL_UNPOOLED: '' },
        reuseExistingServer: false,
      },
    });
    expect(playwrightConfig.webServer).not.toHaveProperty('url');
    const { webServer } = playwrightConfig;
    if (!webServer || Array.isArray(webServer)) {
      throw new Error('Нужен собственный сервер Playwright');
    }
    expect(webServer.command).toContain('--port 0 --strictPort --no-takeover');
    expect(webServer.wait?.stdout?.exec('Local: http://127.0.0.1:49152/')?.groups).toEqual({
      BUNPO_PLAYWRIGHT_ORIGIN: 'http://127.0.0.1:49152',
    });
    expect(webServer.wait?.stdout?.test('Local: http://192.0.2.1:49152/')).toBe(false);
    expect(playwrightConfig.globalSetup).toMatch(/playwrightSetup\.ts$/);
  });

  it('требует отдельное включение и явный URL, даже если URL приложения известен', () => {
    expect(() => requireTestDatabaseUrl({ BUNPO_TEST_DATABASE_URL: testUrl }, '')).toThrow('BUNPO_RUN_DB_TESTS');
    expect(() => requireTestDatabaseUrl({
      BUNPO_RUN_DB_TESTS: '1',
      NUXT_DATABASE_URL: testUrl,
      DATABASE_URL_UNPOOLED: testUrl,
    }, '')).toThrow('BUNPO_TEST_DATABASE_URL');
  });

  it('отклоняет совпадение endpoint с обычным окружением, включая pooled и unpooled адреса', () => {
    const env = { BUNPO_RUN_DB_TESTS: '1', BUNPO_TEST_DATABASE_URL: testUrl };
    const appUrl = 'postgresql://app:local-placeholder@ep-test-pooler.example.invalid/bunpo';
    expect(() => requireTestDatabaseUrl({ ...env, DATABASE_URL_UNPOOLED: appUrl }, '')).toThrow('endpoint');
    expect(() => requireTestDatabaseUrl({ ...env, NITRO_DATABASE_URL: appUrl }, '')).toThrow('endpoint');
    expect(() => requireTestDatabaseUrl(env, `NUXT_DATABASE_URL=${appUrl}`)).toThrow('endpoint');
  });

  it('сравнивает закодированные имена и адреса хостов из параметров приложения', () => {
    const env = { BUNPO_RUN_DB_TESTS: '1', BUNPO_TEST_DATABASE_URL: testUrl };
    expect(() => requireTestDatabaseUrl({ ...env, NUXT_DATABASE_URL: testUrl.replace('ep-test', 'ep-%74est') }, '')).toThrow('endpoint');
    const appUrl = 'postgresql://app:local-placeholder@ep-other.example.invalid/bunpo?host=ep-test-pooler.example.invalid';
    expect(() => requireTestDatabaseUrl({ ...env, DATABASE_URL_UNPOOLED: appUrl }, '')).toThrow('endpoint');
    const wsHost = 'postgresql://app:local-placeholder@ep-other.example.invalid/bunpo?host=ep-%2574est.example.invalid';
    expect(() => requireTestDatabaseUrl({ ...env, NUXT_DATABASE_URL: wsHost }, '')).toThrow('endpoint');
  });

  it('отклоняет ссылки на переменные в адресе приложения до проверки ветки', () => {
    const env = { BUNPO_RUN_DB_TESTS: '1', BUNPO_TEST_DATABASE_URL: testUrl };
    for (const placeholder of ['${APP_HOST}', '$1', '$:HOST']) {
      const dotenv = `NUXT_DATABASE_URL=postgresql://app:local-placeholder@${placeholder}/bunpo`;
      expect(() => requireTestDatabaseUrl(env, dotenv)).toThrow('endpoint');
    }
  });

  it('проверяет синтаксис присваивания Nuxt из .env', () => {
    const env = { BUNPO_RUN_DB_TESTS: '1', BUNPO_TEST_DATABASE_URL: testUrl };
    expect(() => requireTestDatabaseUrl(env, `NUXT_DATABASE_URL: "${testUrl}"\n`)).toThrow('совпадает');
  });

  it('отклоняет PGOPTIONS процесса и файла окружения', () => {
    const env = { BUNPO_RUN_DB_TESTS: '1', BUNPO_TEST_DATABASE_URL: testUrl };
    expect(() => requireTestDatabaseUrl({ ...env, PGOPTIONS: '-c endpoint=ep-app' }, '')).toThrow('PGOPTIONS');
    expect(() => requireTestDatabaseUrl(env, 'PGOPTIONS: "-c endpoint=ep-app"\n')).toThrow('PGOPTIONS');
  });

  it('принимает отдельный PostgreSQL endpoint и не включает ошибочный URL в сообщение', () => {
    const env = { BUNPO_RUN_DB_TESTS: '1', BUNPO_TEST_DATABASE_URL: testUrl };
    expect(requireTestDatabaseUrl(env, 'NUXT_DATABASE_URL=postgresql://app:local-placeholder@ep-app.example.invalid/bunpo')).toBe(testUrl);
    const secret = 'invalid-with-local-placeholder';
    expect(() => requireTestDatabaseUrl({ ...env, BUNPO_TEST_DATABASE_URL: secret }, '')).not.toThrow(secret);
    expect(() => requireTestDatabaseUrl({ ...env, BUNPO_TEST_DATABASE_URL: secret }, '')).toThrow('PostgreSQL');
  });
});
