import { defineVitestProject } from '@nuxt/test-utils/config';
import { defineConfig } from 'vitest/config';

// Даже Nuxt-тесты с серверными обработчиками не получают URL приложения.
process.env.NITRO_DATABASE_URL = '';
process.env.NUXT_DATABASE_URL = '';
process.env.DATABASE_URL_UNPOOLED = '';
process.env.PGOPTIONS = '';

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'unit',
          include: ['tests/unit/**/*.test.ts'],
          environment: 'node',
        },
      },
      await defineVitestProject({
        test: {
          name: 'nuxt',
          include: ['tests/nuxt/**/*.test.ts'],
          environment: 'nuxt',
          environmentOptions: {
            nuxt: {
              dotenv: { fileName: '.env.example' },
              // Регистрация worker проверяется в браузере. Виртуальный модуль PWA не загружается в Vitest.
              overrides: { pwa: { client: { registerPlugin: false } } },
            },
          },
        },
      }),
    ],
  },
});
