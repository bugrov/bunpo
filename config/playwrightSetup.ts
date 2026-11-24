import { setTimeout as delay } from 'node:timers/promises';
import type { FullConfig } from '@playwright/test';

export default async function setup(config: FullConfig) {
  const origin = process.env.BUNPO_PLAYWRIGHT_ORIGIN;
  const run = config.webServer?.env?.BUNPO_PLAYWRIGHT_RUN;
  if (!origin || !run) {
    throw new Error('Playwright не получил адрес и идентификатор запущенного Nuxt');
  }

  const deadline = Date.now() + 90_000;
  const sessionUrl = new URL('/api/_auth/session', origin);
  while (Date.now() < deadline) {
    const response = await fetch(sessionUrl, { redirect: 'error', signal: AbortSignal.timeout(1_000) }).catch(() => undefined);
    const ready = response?.ok && response.headers.get('x-bunpo-playwright-run') === run;
    await response?.body?.cancel();
    if (ready) {
      process.env.PLAYWRIGHT_TEST_BASE_URL = origin;

      return;
    }
    await delay(200);
  }

  throw new Error('Запущенный для Playwright Nitro не подтвердил готовность');
}
