import { fileURLToPath } from 'node:url';
import { removeDevOnlyPages } from './config/devPages';
import { tailwindReference } from './config/tailwindReference';

// Прямые слэши нужны Tailwind на Windows тоже.
const cssEntry = fileURLToPath(new URL('./app/assets/css/main.css', import.meta.url)).replaceAll('\\', '/');
const playwrightRun = process.env.BUNPO_PLAYWRIGHT_RUN;

// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },
  modules: ['@nuxt/eslint', 'nuxt-auth-utils'],
  // Всё приложение это SPA: в HTML нет персональных данных. Лендинг тоже клиентский (поисковикам сайт закрыт через robots.txt).
  ssr: false,
  runtimeConfig: { databaseUrl: '' },
  css: ['~/assets/css/main.css'],
  vite: {
    // Дописывает @reference в стили компонентов до того, как Sass и Tailwind их обработают.
    plugins: [tailwindReference(cssEntry)],
  },
  // Tailwind подключён через PostCSS, а не Vite-плагином: PostCSS в Vite идёт после Sass,
  // поэтому @apply внутри SCSS (с вложенностью &__element) обрабатывается уже раскрытым.
  postcss: {
    plugins: { '@tailwindcss/postcss': {} },
  },
  app: {
    head: {
      htmlAttrs: { lang: 'ru', class: 'dark' },
      title: 'Bunpo',
    },
  },
  components: [{ path: '~/components', pathPrefix: false, extensions: ['vue'] }],
  nitro: {
    // Контент грамматики читается сервером через useStorage('assets:content').
    serverAssets: [{ baseName: 'content', dir: fileURLToPath(new URL('./content', import.meta.url)) }],
  },
  $development: {
    routeRules: playwrightRun ? {
      '/api/_auth/session': { headers: { 'x-bunpo-playwright-run': playwrightRun } },
    } : {},
    hooks: {
      'vite:extend': ({ config }) => {
        // Дополняем стандартные запреты Vite. YAML выдаёт только Nitro после проверки сессии.
        config.server?.fs?.deny?.push('**/content/**');
      },
    },
  },
  $production: {
    hooks: {
      'pages:extend': removeDevOnlyPages,
    },
  },
  typescript: {
    strict: true,
    // Тесты и конфиги тестов проверяются вместе с остальным кодом (и видны ESLint).
    nodeTsConfig: {
      include: ['../tests/**/*', '../config/**/*', '../drizzle.config.ts', '../vitest.config.ts', '../playwright.config.ts'],
    },
  },
});
