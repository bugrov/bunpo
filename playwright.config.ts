import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { defineConfig, devices } from '@playwright/test';
import { requireTestDatabaseUrl } from './config/testDatabase';

export const createPlaywrightConfig = (withDatabase: boolean) => {
  const databaseUrl = withDatabase ? requireTestDatabaseUrl() : '';

  return defineConfig({
    testDir: fileURLToPath(new URL('./tests/e2e', import.meta.url)),
    globalSetup: fileURLToPath(new URL('./config/playwrightSetup.ts', import.meta.url)),
    fullyParallel: true,
    forbidOnly: Boolean(process.env.CI),
    retries: process.env.CI ? 2 : 0,
    reporter: process.env.CI ? 'github' : 'list',
    ...(withDatabase ? { grep: /@db/ } : { grepInvert: /@db/ }),
    use: {
      trace: 'on-first-retry',
    },
    projects: [
      { name: 'mobile', use: { ...devices['Pixel 7'] } },
      { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    ],
    webServer: {
      cwd: import.meta.dirname,
      command: 'pnpm dev --host 127.0.0.1 --port 0 --strictPort --no-takeover --no-tui --dotenv .env.example',
      env: {
        NITRO_DATABASE_URL: databaseUrl,
        NUXT_DATABASE_URL: databaseUrl,
        DATABASE_URL_UNPOOLED: '',
        BUNPO_TEST_DATABASE_URL: '',
        PGOPTIONS: '',
        BUNPO_PLAYWRIGHT_RUN: randomBytes(16).toString('hex'),
        NUXT_APP_SECRET: randomBytes(32).toString('hex'),
      },
      wait: { stdout: /Local:\s+(?<BUNPO_PLAYWRIGHT_ORIGIN>http:\/\/127\.0\.0\.1:\d{1,5})\// },
      reuseExistingServer: false,
      timeout: 120_000,
    },
  });
};

export default createPlaywrightConfig(false);
