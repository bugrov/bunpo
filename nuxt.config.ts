import { fileURLToPath } from 'node:url';
import type { ModuleOptions as PwaOptions } from '@vite-pwa/nuxt';
import { removeDevOnlyPages } from './config/devPages';
import { tailwindReference } from './config/tailwindReference';

// Прямые слэши нужны Tailwind на Windows тоже.
const cssEntry = fileURLToPath(new URL('./app/assets/css/main.css', import.meta.url)).replaceAll('\\', '/');
const playwrightRun = process.env.BUNPO_PLAYWRIGHT_RUN;
const pwaThemeColor = '#0b0b0c';
const appleTouchIcon = '/icons/apple-touch-icon.png';
const pwaIcons = [
  { src: '/icons/icon-192.png', sizes: '192x192' },
  { src: '/icons/icon-512.png', sizes: '512x512' },
  { src: '/icons/icon-maskable-512.png', sizes: '512x512', purpose: 'maskable' },
];
const precacheIcons = [...pwaIcons.map(({ src }) => src), appleTouchIcon].map(path => path.slice(1));

// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },
  modules: ['@nuxt/eslint', 'nuxt-auth-utils', '@vite-pwa/nuxt'],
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
      meta: [{ name: 'theme-color', content: pwaThemeColor }],
      link: [
        { rel: 'manifest', href: '/manifest.webmanifest' },
        { rel: 'apple-touch-icon', href: appleTouchIcon, sizes: '180x180' },
      ],
    },
  },
  pwa: {
    registerType: 'prompt',
    devOptions: { enabled: false },
    manifest: {
      id: '/',
      name: 'Bunpo',
      short_name: 'Bunpo',
      lang: 'ru',
      display: 'standalone',
      start_url: '/',
      scope: '/',
      background_color: pwaThemeColor,
      theme_color: pwaThemeColor,
      icons: pwaIcons.map(icon => ({ ...icon, type: 'image/png' })),
    },
    generateSW: {
      globPatterns: [...precacheIcons],
      // Модуль добавляет служебный манифест Nuxt к шаблонам. Оставляем только иконки.
      manifestTransforms: [entries => ({
        manifest: entries.filter(({ url }) => precacheIcons.includes(url)),
        warnings: [],
      })],
      navigateFallback: null,
      runtimeCaching: [],
      skipWaiting: false,
      clientsClaim: false,
    },
  } satisfies Partial<PwaOptions>,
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
