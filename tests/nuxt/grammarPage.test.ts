import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime';
import type { H3Event } from 'h3';
import { enableAutoUnmount, flushPromises, type VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';
import GrammarPage from '~/components/pages/GrammarPage.vue';
import type { GrammarCatalogItem, GrammarCatalogResponse } from '#shared/types';

const account = ref({ id: 'first-user' });
const refreshSession = vi.fn();
mockNuxtImport('useUserSession', () => () => ({ user: account, fetch: refreshSession }));

const fetchApi = vi.fn<(path: string, options: { query?: Record<string, string | boolean>; method?: 'PUT'; body?: unknown }) => unknown>();
const favoritePath = '/api/grammar/n5-favorite/favorite';
const respond = async (event: H3Event, path: string, options: Parameters<typeof fetchApi>[1]) => {
  try {
    return await fetchApi(path, options);
  } catch (error) {
    event.node.res.statusCode = error instanceof Error && 'statusCode' in error && typeof error.statusCode === 'number'
      ? error.statusCode : 503;

    return { message: 'Запрос не выполнен' };
  }
};
registerEndpoint('/api/grammar', (event) => {
  const params = new URL(event.node.req.url ?? '/', 'http://test.local').searchParams;
  const query = Object.fromEntries([...params].map(([key, value]) => [key, key === 'favoritesOnly' ? value === 'true' : value]));

  return respond(event, '/api/grammar', { query });
});
registerEndpoint(favoritePath, { method: 'PUT', handler: async (event) => {
  const source = event.web?.request?.body ?? event._requestBody;
  const { req } = event.node;
  const raw = source === undefined && 'body' in req ? req.body : undefined;
  const body: unknown = source === undefined
    ? typeof raw === 'string' ? JSON.parse(raw) as unknown : raw
    : await new Response(source).json();

  return respond(event, favoritePath, { method: 'PUT', body });
} });
const item = (id: string, favorite: boolean | null = false, progress: GrammarCatalogItem['progress'] = null): GrammarCatalogItem => ({
  topic: { id, title: id, level: id.startsWith('n4') ? 'n4' : 'n5', summary: 'Описание', register: 'neutral', status: 'reviewed' },
  progress,
  favorite,
});
const page = (
  items: GrammarCatalogItem[],
  { progress = true, favorites = true, nextCursor = null }: Partial<GrammarCatalogResponse['availability'] & Pick<GrammarCatalogResponse, 'nextCursor'>> = {},
): GrammarCatalogResponse => ({ items, total: items.length + Number(nextCursor !== null), hasMore: nextCursor !== null, nextCursor, availability: { progress, favorites } });

const button = (wrapper: VueWrapper, label: string) => {
  const result = wrapper.findAll('button').find((target) => target.text() === label);
  if (!result) {
    throw new Error(`Кнопка «${label}» не найдена`);
  }

  return result;
};
const show = async (wrapper: VueWrapper, text: string) => vi.waitFor(() => {
  expect(wrapper.text()).toContain(text);
});

enableAutoUnmount(afterEach);
beforeEach(() => {
  account.value = { id: 'first-user' };
  fetchApi.mockReset();
  refreshSession.mockReset();
  refreshSession.mockResolvedValue(undefined);
});

describe('каталог грамматики', () => {
  it('показывает частичную ошибку и восстанавливает выбранные фильтры с первой порции', async () => {
    fetchApi.mockResolvedValue(page([item('n5-initial')]));
    const wrapper = await mountSuspended(GrammarPage);
    await show(wrapper, 'n5-initial');

    await wrapper.findAll('select')[1]?.setValue('learned');
    await show(wrapper, 'n5-initial');
    fetchApi.mockResolvedValue(page([item('n5-fallback', null)], { progress: false, favorites: false }));
    await button(wrapper, 'Только избранное').trigger('click');
    await show(wrapper, 'n5-fallback');
    const catalog = wrapper.get('ul');
    expect(catalog.text()).not.toContain('Не изучено');
    expect(catalog.get('button').attributes('aria-pressed')).toBeUndefined();
    expect(catalog.get('button').element.disabled).toBe(true);
    expect(button(wrapper, 'Только избранное').attributes('aria-pressed')).toBe('true');
    expect(wrapper.get('[role="alert"]').text()).toContain('временно');

    fetchApi.mockResolvedValue(page([item('n5-restored', true, { theoryCompletedAt: null, passedAt: '2026-01-01', due: false })]));
    await button(wrapper, 'Повторить загрузку').trigger('click');
    await show(wrapper, 'n5-restored');
    expect(fetchApi).toHaveBeenLastCalledWith('/api/grammar', expect.objectContaining({ query: { studyStatus: 'learned', favoritesOnly: true } }));
    expect(catalog.text()).toContain('Изучено');
    expect(catalog.get('button').attributes('aria-pressed')).toBe('true');
    expect(wrapper.find('[role="alert"]').exists()).toBe(false);
  });

  it('игнорирует устаревшую дозагрузку и устаревшую первую порцию при смене фильтра или пользователя', async () => {
    fetchApi.mockResolvedValue(page([item('n5-initial')], { nextCursor: 'n5-initial' }));
    const wrapper = await mountSuspended(GrammarPage);
    await show(wrapper, 'n5-initial');
    const more = Promise.withResolvers<GrammarCatalogResponse>();
    fetchApi.mockReturnValueOnce(more.promise);
    await button(wrapper, 'Показать ещё').trigger('click');
    expect(button(wrapper, 'Показать ещё').attributes('aria-disabled')).toBe('true');

    const old = Promise.withResolvers<GrammarCatalogResponse>();
    fetchApi.mockReturnValueOnce(old.promise);
    await wrapper.get('select').setValue('n4');
    await vi.waitFor(() => {
      expect(fetchApi).toHaveBeenCalledTimes(3);
    });
    fetchApi.mockResolvedValue(page([item('n4-current')]));
    account.value = { id: 'second-user' };
    await show(wrapper, 'n4-current');
    more.resolve(page([item('n5-old-tail')]));
    old.resolve(page([item('n4-old-owner')]));
    await flushPromises();
    expect(wrapper.text()).not.toMatch(/n5-initial|n5-old-tail|n4-old-owner/);
    expect(wrapper.text()).toContain('n4-current');
  });

  it('повторяет дозагрузку с тем же курсором после сетевого сбоя и исключает дубли', async () => {
    const first = item('n5-initial');
    fetchApi.mockResolvedValue(page([first], { nextCursor: first.topic.id }));
    const wrapper = await mountSuspended(GrammarPage);
    await show(wrapper, first.topic.id);
    fetchApi.mockRejectedValueOnce(new Error('Сеть недоступна'));
    await button(wrapper, 'Показать ещё').trigger('click');
    await show(wrapper, 'Не удалось загрузить следующие темы');
    expect(wrapper.get('ul').text()).toContain(first.topic.id);
    fetchApi.mockResolvedValueOnce(page([first, item('n5-tail')]));
    await button(wrapper, 'Показать ещё').trigger('click');
    await show(wrapper, 'n5-tail');
    expect(wrapper.findAll('li')).toHaveLength(2);
    expect(fetchApi).toHaveBeenLastCalledWith('/api/grammar', expect.objectContaining({ query: { after: first.topic.id } }));
  });

  it('при возврате фокуса атомарно обновляет обе загруженные порции', async () => {
    const first = item('n5-first');
    const last = item('n5-last');
    fetchApi.mockResolvedValue(page([first], { nextCursor: first.topic.id }));
    const wrapper = await mountSuspended(GrammarPage);
    await show(wrapper, first.topic.id);
    fetchApi.mockResolvedValueOnce(page([last]));
    await button(wrapper, 'Показать ещё').trigger('click');
    await show(wrapper, last.topic.id);

    fetchApi.mockResolvedValueOnce(page([first], { nextCursor: first.topic.id }));
    fetchApi.mockResolvedValueOnce(page([{ ...last, favorite: true }]));
    window.dispatchEvent(new Event('focus'));
    await vi.waitFor(() => {
      expect(refreshSession).toHaveBeenCalledTimes(1);
      expect(wrapper.get('li:last-child button').attributes('aria-pressed')).toBe('true');
    });
    expect(wrapper.findAll('li').map((row) => row.attributes('data-topic-id'))).toEqual([first.topic.id, last.topic.id]);
  });

  it('проверяет сеанс при фокусе и снимает фильтры при смене аккаунта', async () => {
    fetchApi.mockResolvedValue(page([item('n5-old-account', true)]));
    const wrapper = await mountSuspended(GrammarPage);
    await show(wrapper, 'n5-old-account');
    await button(wrapper, 'Только избранное').trigger('click');
    await show(wrapper, 'n5-old-account');
    const session = Promise.withResolvers<undefined>();
    refreshSession.mockImplementationOnce(async () => {
      await session.promise;
      account.value = { id: 'second-user' };
    });
    fetchApi.mockResolvedValue(page([item('n5-new-account')]));
    window.dispatchEvent(new Event('focus'));
    await vi.waitFor(() => {
      expect(wrapper.get('section').classes()).toContain('grammar-page__results--verifying');
    });
    session.resolve(undefined);
    await show(wrapper, 'n5-new-account');
    expect(wrapper.text()).not.toContain('n5-old-account');
    expect(button(wrapper, 'Только избранное').attributes('aria-pressed')).toBe('false');
    expect(fetchApi).toHaveBeenLastCalledWith('/api/grammar', { query: {} });
  });

  it('при смене доступности между порциями перечитывает выдачу с начала', async () => {
    fetchApi.mockResolvedValue(page([item('n5-initial', null)], { nextCursor: 'n5-initial', favorites: false }));
    const wrapper = await mountSuspended(GrammarPage);
    await show(wrapper, 'n5-initial');
    fetchApi.mockResolvedValueOnce(page([item('n5-different-tail', true)]));
    fetchApi.mockResolvedValue(page([item('n5-restarted', true)]));
    await button(wrapper, 'Показать ещё').trigger('click');
    await show(wrapper, 'n5-restarted');
    expect(wrapper.text()).not.toMatch(/n5-initial|n5-different-tail/);
    expect(fetchApi).toHaveBeenLastCalledWith('/api/grammar', expect.objectContaining({ query: {} }));
  });

  it('начинает с первой порции после 409 и объединяет события возврата фокуса', async () => {
    fetchApi.mockResolvedValue(page([item('n5-initial')], { nextCursor: 'n5-initial' }));
    const wrapper = await mountSuspended(GrammarPage);
    await show(wrapper, 'n5-initial');
    fetchApi.mockRejectedValueOnce(Object.assign(new Error('Курсор устарел'), { statusCode: 409 }));
    const first = Promise.withResolvers<GrammarCatalogResponse>();
    fetchApi.mockReturnValueOnce(first.promise);
    await button(wrapper, 'Показать ещё').trigger('click');
    await vi.waitFor(() => {
      expect(fetchApi).toHaveBeenCalledTimes(3);
    });
    window.dispatchEvent(new Event('focus'));
    window.dispatchEvent(new Event('focus'));
    first.resolve(page([item('n5-reloaded')]));
    await show(wrapper, 'n5-reloaded');
    expect(fetchApi).toHaveBeenCalledTimes(3);
    expect(fetchApi).toHaveBeenLastCalledWith('/api/grammar', { query: {} });
  });

  it('снимает последнюю закладку отдельной кнопкой и показывает пустое избранное', async () => {
    fetchApi.mockResolvedValue(page([item('n5-favorite', true)]));
    const wrapper = await mountSuspended(GrammarPage);
    await show(wrapper, 'n5-favorite');
    await button(wrapper, 'Только избранное').trigger('click');
    await show(wrapper, 'n5-favorite');
    const row = wrapper.get('li');
    expect(row.get('a').find('button').exists()).toBe(false);
    fetchApi.mockResolvedValueOnce({ favorite: false }).mockResolvedValue(page([]));
    await row.get('button').trigger('click');
    await show(wrapper, 'В избранном пока нет тем.');
    expect(wrapper.find('li').exists()).toBe(false);
    expect(fetchApi).toHaveBeenCalledWith('/api/grammar/n5-favorite/favorite', expect.objectContaining({ method: 'PUT', body: { favorite: false } }));
    expect(fetchApi).toHaveBeenLastCalledWith('/api/grammar', expect.objectContaining({ query: { favoritesOnly: true } }));
  });

  it('показывает полную ошибку каталога и повторяет первую загрузку', async () => {
    fetchApi.mockRejectedValueOnce(new Error('Каталог недоступен'));
    const wrapper = await mountSuspended(GrammarPage);
    await show(wrapper, 'Не удалось загрузить темы.');
    expect(wrapper.find('ul').exists()).toBe(false);
    fetchApi.mockResolvedValue(page([]));
    await button(wrapper, 'Повторить загрузку').trigger('click');
    await show(wrapper, 'Тем пока нет.');
  });
});
