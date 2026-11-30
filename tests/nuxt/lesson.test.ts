import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime';
import { enableAutoUnmount, flushPromises } from '@vue/test-utils';
import type { VueWrapper } from '@vue/test-utils';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ExerciseChoice, LessonFlow, LessonPage, LessonPractice, UiKanaInput } from '#components';
import { attemptAnswerSchema } from '#shared/schemas/progress';
import type { AttemptAnswerDto, AttemptTurnDto, ExercisePrompt, GrammarTheory, LessonResult } from '#shared/types';

const { fetchApi, mockRoute } = vi.hoisted(() => ({
  fetchApi: vi.fn<(path: string, options: { body: unknown; method: string }) => unknown>(),
  mockRoute: vi.fn(),
}));
mockNuxtImport('useRoute', () => mockRoute);
const account = ref({ id: 'test-user' });
const refreshSession = vi.fn();
mockNuxtImport('useUserSession', () => () => ({ user: account, fetch: refreshSession }));
enableAutoUnmount(afterEach);

const point: GrammarTheory = {
  id: 'n5-test', level: 'n5', status: 'draft', register: 'neutral', tags: [],
  title: 'Тест', summary: 'Краткое правило', formation: ['Форма'], explanation: 'Правило для теста',
  examples: [], dialogues: [], pitfalls: [], related: [], prerequisites: [],
};
const progressUrl = '/api/progress';
const theoryUrl = `${progressUrl}/${point.id}/theory`;
const favoriteUrl = `/api/grammar/${point.id}/favorite`;
const otherFavoriteUrl = '/api/grammar/n5-other/favorite';
const startUrl = `${progressUrl}/${point.id}/attempts`;
const answersUrl = '/api/attempts/attempt/answers';
const timestamp = '2026-11-23T12:00:00.000Z';
const started = { topics: { [point.id]: { generation: 2, theoryCompletedAt: timestamp, passedAt: null } } };
const empty = { topics: {} };
const exercise = { type: 'choice', prompt: 'Задание', options: ['Да', 'Нет'] } as const;
const result: LessonResult = { total: 5, firstTryCorrect: 5, mistakes: 0, accuracy: 1, passed: true, grade: 'good' };
const turn = (step = 0, solved = 0, prompt: ExercisePrompt = { ...exercise, options: [...exercise.options] }, attemptId = 'attempt'): AttemptTurnDto =>
  ({ attemptId, step, total: 5, solved, exercise: prompt });

const buttonWithText = (wrapper: Pick<VueWrapper, 'findAll'>, text: string) => {
  const button = wrapper.findAll('button').find((item) => item.text() === text);
  if (!button) {
    throw new Error(`Кнопка «${text}» не найдена`);
  }

  return button;
};

const waitForButton = (wrapper: Pick<VueWrapper, 'findAll'>, text: string) => vi.waitFor(() => {
  const button = buttonWithText(wrapper, text);
  expect(button.attributes('disabled')).toBeUndefined();

  return button;
});

beforeAll(() => {
  const mockEndpoint = (path: string, method: 'GET' | 'POST' | 'PUT') => {
    registerEndpoint(path, { method, handler: async (event) => {
      const source = event.web?.request?.body ?? event._requestBody;
      const req = event.node.req;
      const raw = source === undefined && 'body' in req ? req.body : undefined;
      const body: unknown = source === undefined
        ? typeof raw === 'string' ? JSON.parse(raw) as unknown : raw
        : await new Response(source).json();

      try {
        return await fetchApi(path, { body, method });
      } catch (error) {
        event.node.res.statusCode = error instanceof Error && 'statusCode' in error && typeof error.statusCode === 'number'
          ? error.statusCode
          : 503;

        return { message: 'Запрос не выполнен' };
      }
    } });
  };

  mockEndpoint('/api/grammar/n5-test', 'GET');
  mockEndpoint('/api/grammar/n5-other', 'GET');
  mockEndpoint(favoriteUrl, 'GET');
  mockEndpoint(favoriteUrl, 'PUT');
  mockEndpoint(otherFavoriteUrl, 'GET');
  mockEndpoint(progressUrl, 'GET');
  mockEndpoint(theoryUrl, 'PUT');
  mockEndpoint(startUrl, 'POST');
  mockEndpoint(answersUrl, 'POST');
});

beforeEach(() => {
  fetchApi.mockReset();
  account.value = { id: 'test-user' };
  refreshSession.mockReset();
  refreshSession.mockResolvedValue(undefined);
});

describe('словарные подсказки', () => {
  const prompt = 'Скажите вежливо. Слова: 窓（まど） — окно; 開ける（あける） — открывать; ゆっくり — медленно';
  const exercises: ExercisePrompt[] = [
    { type: 'choice', prompt, options: ['Да', 'Нет'] },
    { type: 'cloze', translation: prompt, segments: [{ kind: 'blank' }] },
    { type: 'reorder', translation: prompt, words: ['窓を', '開けます'] },
    { type: 'translate', prompt },
  ];

  it.each(exercises)('отделяет задание от списка слов в $type', async (exercise) => {
    const wrapper = await mountSuspended(LessonPractice, { props: { initialTurn: turn(0, 0, exercise) } });
    const fieldset = wrapper.get('fieldset');
    expect(fieldset.findAll('legend, p').map((element) => element.text())).toContain('Скажите вежливо.');
    const words = fieldset.findAll('ul li');
    expect(words).toHaveLength(3);
    expect(words[0]?.get('rt').text()).toBe('まど');
    expect(words[0]?.text()).toContain('— окно');
    expect(words[1]?.get('rt').text()).toBe('あける');
    expect(words[2]?.text()).toBe('ゆっくり — медленно');
  });

  it('показывает условие без списка, если словарных подсказок нет', async () => {
    const wrapper = await mountSuspended(LessonPractice, { props: { initialTurn: turn() } });
    expect(wrapper.get('legend').text()).toBe('Задание');
    expect(wrapper.get('fieldset').find('ul').exists()).toBe(false);
  });
});

describe('LessonPage', () => {
  it('открывает теорию без попытки и не смешивает темы после навигации', async () => {
    const other = { ...point, id: 'n5-other', title: 'Другая тема' };
    const old = Promise.withResolvers<AttemptTurnDto>();
    const route = reactive({ params: { id: point.id } });
    mockRoute.mockReturnValue(route);
    fetchApi.mockImplementation((path: string) => {
      switch (path) {
        case '/api/grammar/n5-test':
          return point;
        case '/api/grammar/n5-other':
          return other;
        case favoriteUrl:
        case otherFavoriteUrl:
          return { favorite: false };
        case progressUrl:
          return started;
        case startUrl:
          return old.promise;
        default:
          throw new Error(`Неожиданный API ${path}`);
      }
    });
    const wrapper = await mountSuspended(LessonPage);
    await vi.waitFor(() => {
      expect(wrapper.get('h1').text()).toBe(point.title);
    });
    const start = await waitForButton(wrapper, 'Начать практику');
    expect(fetchApi.mock.calls.map(([path]) => path).filter((path) => path !== favoriteUrl)).toEqual(['/api/grammar/n5-test', progressUrl]);
    await start.trigger('click');
    await vi.waitFor(() => {
      expect(fetchApi.mock.lastCall?.[0]).toBe(startUrl);
    });

    route.params.id = other.id;
    await vi.waitFor(() => {
      expect(wrapper.get('h1').text()).toBe(other.title);
    });
    old.resolve(turn());
    await flushPromises();
    expect(wrapper.find('progress').exists()).toBe(false);
    await waitForButton(wrapper, 'Начать практику');
  });
});

describe('избранное в уроке', () => {
  const other = { ...point, id: 'n5-other', title: 'Другая тема' };
  const bookmark = 'button[aria-label="Избранное"]';
  const mockLesson = (onFavorite: (path: string, method: string) => unknown) => {
    const route = reactive({ params: { id: point.id } });
    mockRoute.mockReturnValue(route);
    fetchApi.mockImplementation((path, { method }) => {
      switch (path) {
        case '/api/grammar/n5-test':
          return point;
        case '/api/grammar/n5-other':
          return other;
        case progressUrl:
          return started;
        case favoriteUrl:
        case otherFavoriteUrl:
          return onFavorite(path, method);
        default:
          throw new Error(`Неожиданный API ${path}`);
      }
    });

    return route;
  };
  const expectFavorite = (wrapper: VueWrapper, favorite: boolean) => vi.waitFor(() => {
    expect(wrapper.get(bookmark).attributes('aria-pressed')).toBe(String(favorite));
  });
  const writes = () => fetchApi.mock.calls.filter(([path, { method }]) => path === favoriteUrl && method === 'PUT').map(([, { body }]) => body);

  it.each([true, false])('показывает серверное состояние закладки %s в шапке урока', async (favorite) => {
    mockLesson(() => ({ favorite }));
    const wrapper = await mountSuspended(LessonPage);
    await expectFavorite(wrapper, favorite);
    expect(wrapper.get('header').get(bookmark).element.closest('a')).toBeNull();
    expect(wrapper.get('h1').text()).toBe(point.title);
  });

  it('загружает теорию и оставляет практику доступной до ответа избранного и после его ошибки', async () => {
    const read = Promise.withResolvers<{ favorite: boolean }>();
    let response = read.promise;
    const route = mockLesson(() => response);
    const wrapper = await mountSuspended(LessonPage);
    await waitForButton(wrapper, 'Начать практику');
    expect(wrapper.get('h1').text()).toBe(point.title);
    const unknown = wrapper.get('button[aria-label="Избранное недоступно"]');
    expect(unknown.attributes('aria-pressed')).toBeUndefined();
    expect(unknown.attributes('aria-busy')).toBe('true');
    expect(unknown.attributes('disabled')).toBeDefined();

    read.reject(new Error('Избранное недоступно'));
    await vi.waitFor(() => {
      expect(unknown.attributes('aria-busy')).toBeUndefined();
    });
    const header = wrapper.get('header');
    expect(header.text()).not.toMatch(/Избранное недоступно|Повторить загрузку/);
    expect(unknown.attributes('title')).toBe('Избранное недоступно');
    expect(unknown.attributes('aria-pressed')).toBeUndefined();
    await waitForButton(wrapper, 'Начать практику');
    response = Promise.resolve({ favorite: true });
    route.params.id = other.id;
    await vi.waitFor(() => {
      expect(wrapper.get('h1').text()).toBe(other.title);
    });
    route.params.id = point.id;
    await vi.waitFor(() => {
      expect(wrapper.get('h1').text()).toBe(point.title);
    });
    await expectFavorite(wrapper, true);
    expect(fetchApi.mock.calls.filter(([path]) => path === favoriteUrl)).toHaveLength(2);
  });

  it('блокирует повторный PUT, повторяет исходное значение при сбое и затем удаляет закладку', async () => {
    const first = Promise.withResolvers<{ favorite: boolean }>();
    let response = first.promise;
    mockLesson((_path, method) => method === 'PUT' ? response : { favorite: false });
    const wrapper = await mountSuspended(LessonPage);
    await expectFavorite(wrapper, false);
    const star = wrapper.get(bookmark);
    const click = star.trigger('click');
    await star.trigger('click');
    await click;
    await vi.waitFor(() => {
      expect(writes()).toEqual([{ favorite: true }]);
      expect(star.attributes('aria-disabled')).toBe('true');
      expect(star.attributes('disabled')).toBeUndefined();
    });

    first.reject(new Error('Ответ потерян'));
    const retry = await vi.waitFor(() => wrapper.get('button[aria-label="Повторить изменение избранного"]'));
    expect(retry.attributes('aria-pressed')).toBeUndefined();
    expect(wrapper.text()).toContain('Не удалось подтвердить изменение избранного');
    response = Promise.resolve({ favorite: true });
    await retry.trigger('click');
    await expectFavorite(wrapper, true);

    response = Promise.resolve({ favorite: false });
    await wrapper.get(bookmark).trigger('click');
    await expectFavorite(wrapper, false);
    expect(writes()).toEqual([{ favorite: true }, { favorite: true }, { favorite: false }]);
  });

  it.each(['GET', 'PUT'])('игнорирует запоздалый %s после смены темы', async (pendingMethod) => {
    const old = Promise.withResolvers<{ favorite: boolean }>();
    const route = mockLesson((path, method) => path === favoriteUrl && method === pendingMethod ? old.promise : { favorite: false });
    const wrapper = await mountSuspended(LessonPage);
    if (pendingMethod === 'PUT') {
      await expectFavorite(wrapper, false);
      await wrapper.get(bookmark).trigger('click');
    }
    await vi.waitFor(() => {
      expect(fetchApi).toHaveBeenCalledWith(favoriteUrl, expect.objectContaining({ method: pendingMethod }));
    });
    route.params.id = other.id;
    await vi.waitFor(() => {
      expect(wrapper.get('h1').text()).toBe(other.title);
    });
    await expectFavorite(wrapper, false);
    old.resolve({ favorite: true });
    await flushPromises();
    expect(wrapper.get(bookmark).attributes('aria-pressed')).toBe('false');
  });

  it('при смене аккаунта на той же теме отклоняет старый ответ закладки', async () => {
    const first = Promise.withResolvers<{ favorite: boolean }>();
    mockLesson(() => account.value.id === 'test-user' ? first.promise : { favorite: false });
    refreshSession.mockImplementationOnce(() => {
      account.value = { id: 'new-user' };

      return Promise.resolve();
    });
    const wrapper = await mountSuspended(LessonPage);
    await waitForButton(wrapper, 'Начать практику');
    window.dispatchEvent(new Event('focus'));
    await expectFavorite(wrapper, false);
    first.resolve({ favorite: true });
    await flushPromises();
    expect(wrapper.get(bookmark).attributes('aria-pressed')).toBe('false');
    expect(refreshSession).toHaveBeenCalledTimes(1);
    expect(fetchApi.mock.calls.filter(([path]) => path === favoriteUrl)).toHaveLength(2);
  });
});

describe('LessonFlow', () => {
  it('открывает диалог сброса и отменяет его без запроса на сервер', async () => {
    fetchApi.mockResolvedValueOnce(started);
    const wrapper = await mountSuspended(LessonFlow, { props: { point } });
    const reset = await waitForButton(wrapper, 'Сбросить прогресс');

    await reset.trigger('click');
    expect(wrapper.get('dialog').attributes('open')).toBeDefined();
    await buttonWithText(wrapper, 'Отмена').trigger('click');
    expect(wrapper.get('dialog').attributes('open')).toBeUndefined();
    expect(fetchApi.mock.calls.map(([path]) => path)).toEqual([progressUrl]);
  });

  it('сохраняет теорию до создания попытки, позволяет повторить запуск и восстанавливает текущий шаг', async () => {
    const resumed = Promise.withResolvers<AttemptTurnDto>();
    fetchApi.mockResolvedValueOnce(empty).mockRejectedValueOnce(new Error('Сеть'))
      .mockResolvedValueOnce({ ...started.topics[point.id], generation: 0 }).mockReturnValueOnce(resumed.promise);
    const wrapper = await mountSuspended(LessonFlow, { props: { point } });
    await (await waitForButton(wrapper, 'Начать практику')).trigger('click');
    await vi.waitFor(() => {
      expect(wrapper.get('[role="alert"]').text()).toContain('Не удалось начать практику');
    });
    expect(fetchApi.mock.calls.map(([path]) => path)).toEqual([progressUrl, theoryUrl]);

    const start = buttonWithText(wrapper, 'Начать практику');
    await Promise.all([start.trigger('click'), start.trigger('click')]);
    await vi.waitFor(() => {
      expect(fetchApi).toHaveBeenCalledTimes(4);
    });
    expect(fetchApi.mock.calls.map(([path]) => path)).toEqual([progressUrl, theoryUrl, theoryUrl, startUrl]);
    expect(fetchApi).toHaveBeenCalledWith(startUrl, expect.objectContaining({ body: { mode: 'lesson', generation: 0 } }));
    resumed.resolve(turn(3, 2));
    await vi.waitFor(() => {
      expect(wrapper.get('progress').attributes('value')).toBe('2');
    });
  });

  it('после сбоя запуска продолжает сохранённую попытку без повторной записи теории', async () => {
    fetchApi.mockResolvedValueOnce(started).mockRejectedValueOnce(new Error('Сеть')).mockResolvedValueOnce(turn(3, 2));
    const wrapper = await mountSuspended(LessonFlow, { props: { point } });
    await (await waitForButton(wrapper, 'Начать практику')).trigger('click');
    await vi.waitFor(() => {
      expect(wrapper.get('[role="alert"]').text()).toContain('Не удалось начать практику');
    });
    await buttonWithText(wrapper, 'Начать практику').trigger('click');
    await vi.waitFor(() => {
      expect(wrapper.get('progress').attributes('value')).toBe('2');
    });
    expect(fetchApi.mock.calls.map(([path]) => path)).toEqual([progressUrl, startUrl, startUrl]);
  });

  it('сохраняет выбор и серверную обратную связь при открытии правила и начинает ручной тест после итога', async () => {
    fetchApi.mockResolvedValueOnce(started).mockResolvedValueOnce(turn(3, 3))
      .mockResolvedValueOnce({ feedback: { correct: true, correctAnswer: 'Да', correctOptionIndex: 0 }, next: turn(4, 4), result: null, dueAt: null })
      .mockResolvedValueOnce({ feedback: { correct: true, correctAnswer: 'Да', correctOptionIndex: 0 }, next: null, result, dueAt: timestamp })
      .mockResolvedValueOnce({ topics: { [point.id]: { ...started.topics[point.id], passedAt: timestamp } } })
      .mockResolvedValueOnce(turn(0, 0, undefined, 'manual'));
    const wrapper = await mountSuspended(LessonFlow, { props: { point } });
    const click = (text: string) => buttonWithText(wrapper, text).trigger('click');
    await (await waitForButton(wrapper, 'Начать практику')).trigger('click');
    await (await waitForButton(wrapper, 'Да')).trigger('click');
    expect(wrapper.find('[role="status"]').exists()).toBe(false);
    expect(wrapper.find('.exercise-choice__option--correct').exists()).toBe(false);

    await click('Показать правило');
    await click('Скрыть правило');
    expect(buttonWithText(wrapper, 'Да').attributes('aria-pressed')).toBe('true');
    await wrapper.get('form').trigger('submit');
    await waitForButton(wrapper, 'Далее');
    expect(wrapper.get('[role="status"]').text()).toBe('Верно!');
    expect(buttonWithText(wrapper, 'Да').classes()).toContain('exercise-choice__option--correct');
    await click('Показать правило');
    expect(wrapper.get('[role="status"]').text()).toBe('Верно!');

    await wrapper.get('form').trigger('submit');
    expect(wrapper.get('progress').attributes('value')).toBe('4');
    expect(buttonWithText(wrapper, 'Нет').attributes('aria-pressed')).toBe('false');
    await click('Да');
    await wrapper.get('form').trigger('submit');
    await waitForButton(wrapper, 'Далее');
    expect(wrapper.get('[role="status"]').text()).toBe('Верно!');
    await wrapper.get('form').trigger('submit');
    expect(wrapper.text()).toContain('Тема пройдена');
    expect(wrapper.text()).toContain('5 из 5 (100%)');
    expect(wrapper.text()).toContain('ответьте верно на все 5 заданий');
    expect(wrapper.text()).toContain('Оценка: Хорошо');

    await (await waitForButton(wrapper, 'Пройти ещё раз')).trigger('click');
    await waitForButton(wrapper, 'Показать правило');
    expect(fetchApi).toHaveBeenLastCalledWith(startUrl, expect.objectContaining({ body: { mode: 'manual', generation: 2 } }));
    expect(wrapper.get('progress').attributes('value')).toBe('0');
    expect(buttonWithText(wrapper, 'Показать правило').attributes('aria-expanded')).toBe('false');
  });

  it.each([[0, 'again'], [4, 'hard']] as const)('показывает %i из 5 после пятого ответа и запускает новую попытку урока', async (score, grade) => {
    fetchApi.mockResolvedValueOnce(started).mockResolvedValueOnce(turn(4, 4))
      .mockResolvedValueOnce({
        feedback: { correct: false, correctAnswer: 'Да', correctOptionIndex: 0 },
        next: null,
        result: { total: 5, firstTryCorrect: score, mistakes: 5 - score, accuracy: score / 5, passed: false, grade } satisfies LessonResult,
        dueAt: timestamp,
      })
      .mockResolvedValueOnce({ topics: { [point.id]: { ...started.topics[point.id], dueAt: timestamp } } })
      .mockResolvedValueOnce(turn(0, 0, undefined, 'lesson-retry'));
    const wrapper = await mountSuspended(LessonFlow, { props: { point } });

    await (await waitForButton(wrapper, 'Начать практику')).trigger('click');
    await (await waitForButton(wrapper, 'Нет')).trigger('click');
    await wrapper.get('form').trigger('submit');
    await waitForButton(wrapper, 'Далее');
    expect(wrapper.get('[role="status"]').text()).toContain('Неверно');
    expect(wrapper.get('progress').attributes('value')).toBe('5');
    await wrapper.get('form').trigger('submit');
    expect(wrapper.text()).toContain(`${String(score)} из 5 (${String(score * 20)}%)`);
    expect(wrapper.text()).toContain('ответьте верно на все 5 заданий');

    await (await waitForButton(wrapper, 'Попробовать ещё раз')).trigger('click');
    await waitForButton(wrapper, 'Показать правило');
    expect(fetchApi).toHaveBeenLastCalledWith(startUrl, expect.objectContaining({ body: { mode: 'lesson', generation: 2 } }));
    expect(wrapper.get('progress').attributes('value')).toBe('0');
  });

  it('после конфликта заново читает состояние и открывает серверный шаг', async () => {
    fetchApi.mockResolvedValueOnce(started).mockResolvedValueOnce(turn())
      .mockRejectedValueOnce(Object.assign(new Error('Конфликт'), { statusCode: 409 }))
      .mockResolvedValueOnce(started).mockResolvedValueOnce(turn(2, 1));
    const wrapper = await mountSuspended(LessonFlow, { props: { point } });
    await (await waitForButton(wrapper, 'Начать практику')).trigger('click');
    await (await waitForButton(wrapper, 'Да')).trigger('click');
    await wrapper.get('form').trigger('submit');
    const recover = await waitForButton(wrapper, 'Восстановить попытку');
    expect(wrapper.get('[role="alert"]').text()).toContain('Попытка изменилась');
    await recover.trigger('click');
    await vi.waitFor(() => {
      expect(wrapper.get('progress').attributes('value')).toBe('1');
    });
    expect(buttonWithText(wrapper, 'Да').attributes('aria-pressed')).toBe('false');
  });
});

describe('LessonPractice', () => {
  it('сохраняет ввод и requestId после сбоя и отправляет один запрос при двойном нажатии', async () => {
    const failed = Promise.withResolvers<AttemptAnswerDto>();
    fetchApi.mockReturnValueOnce(failed.promise).mockResolvedValueOnce({
      feedback: { correct: true, correctAnswer: '本' }, next: null, result, dueAt: timestamp,
    });
    const wrapper = await mountSuspended(LessonPractice, { props: { initialTurn: turn(4, 4, { type: 'translate', prompt: 'Книга' }) } });
    const input = wrapper.get('input');
    const form = wrapper.get('form');
    await input.setValue('hon');
    await Promise.all([form.trigger('submit'), form.trigger('submit')]);
    await vi.waitFor(() => {
      expect(fetchApi).toHaveBeenCalledTimes(1);
    });
    failed.reject(new Error('Сеть'));
    await waitForButton(wrapper, 'Повторить отправку');
    expect(input.element.value).toBe('ほn');
    expect(input.element.readOnly).toBe(true);
    expect(wrapper.get('[role="alert"]').text()).toContain('Не удалось отправить ответ');
    expect(buttonWithText(wrapper, 'Повторить отправку').exists()).toBe(true);
    await form.trigger('submit');
    await waitForButton(wrapper, 'Далее');
    expect(fetchApi).toHaveBeenCalledTimes(2);
    expect(fetchApi.mock.calls[1]?.[1]).toMatchObject({ body: fetchApi.mock.calls[0]?.[1]?.body });
    expect(fetchApi.mock.lastCall?.[0]).toBe(answersUrl);
    expect(attemptAnswerSchema.parse(fetchApi.mock.lastCall?.[1].body)).toMatchObject({
      step: 4, answer: { type: 'translate', text: 'ほん' },
    });
    expect(wrapper.get('[role="status"]').text()).toBe('Верно!');
    await form.trigger('submit');
    expect(wrapper.emitted('finished')).toEqual([[result]]);
  });

  it('показывает пустой пропуск и отправляет японский ввод на проверку', async () => {
    const prompt: ExercisePrompt = { type: 'cloze', translation: 'Это книга.', segments: [{ kind: 'blank' }, { kind: 'text', text: 'です。' }] };
    fetchApi.mockResolvedValueOnce({ feedback: { correct: false, correctAnswer: '本です。' }, next: turn(1, 1, prompt), result: null, dueAt: null });
    const wrapper = await mountSuspended(LessonPractice, { props: { initialTurn: turn(0, 0, prompt) } });
    expect(wrapper.text()).not.toContain('本');
    await wrapper.get('input').setValue('ほん');
    await wrapper.get('form').trigger('submit');
    await waitForButton(wrapper, 'Далее');
    expect(fetchApi.mock.lastCall?.[0]).toBe(answersUrl);
    expect(attemptAnswerSchema.parse(fetchApi.mock.lastCall?.[1].body)).toMatchObject({
      step: 0, answer: { type: 'cloze', inputs: ['ほん'] },
    });
    expect(wrapper.get('[role="status"]').text()).toContain('本です。');
  });

  it('показывает слова в порядке сервера и сохраняет повторяющиеся слова в ответе', async () => {
    const prompt: ExercisePrompt = { type: 'reorder', translation: 'Перевод', words: ['は', '学生', 'は'] };
    fetchApi.mockResolvedValueOnce({ feedback: { correct: true, correctAnswer: '学生はは' }, next: null, result, dueAt: timestamp });
    const wrapper = await mountSuspended(LessonPractice, { props: { initialTurn: turn(4, 4, prompt) } });
    const pool = wrapper.get('[aria-label="Слова"]');
    expect(pool.findAll('button').map((button) => button.text())).toEqual(prompt.words);
    await pool.findAll('button')[1]?.trigger('click');
    await pool.findAll('button')[0]?.trigger('click');
    await pool.findAll('button')[0]?.trigger('click');
    await wrapper.get('form').trigger('submit');
    await waitForButton(wrapper, 'Далее');
    expect(fetchApi.mock.lastCall?.[0]).toBe(answersUrl);
    expect(attemptAnswerSchema.parse(fetchApi.mock.lastCall?.[1].body)).toMatchObject({
      step: 4, answer: { type: 'reorder', words: ['学生', 'は', 'は'] },
    });
  });
});

describe('ExerciseChoice', () => {
  it('перемешивает варианты и сохраняет исходный индекс ответа', async () => {
    const rng = vi.spyOn(Math, 'random').mockReturnValue(0.99);
    try {
      const wrapper = await mountSuspended(ExerciseChoice, {
        props: { exercise: { ...exercise, options: [...exercise.options] }, locked: false },
      });
      expect(wrapper.findAll('button').map((button) => button.text())).toEqual(['Нет', 'Да']);
      await buttonWithText(wrapper, 'Да').trigger('click');
      expect(wrapper.emitted('update:answer')).toEqual([[{ type: 'choice', index: 0 }]]);
    } finally {
      rng.mockRestore();
    }
  });
});

describe('японский ввод в уроке', () => {
  it('преобразует ромадзи и оставляет хвостовое n до проверки', async () => {
    const wrapper = await mountSuspended(UiKanaInput);
    const input = wrapper.get('input');

    await input.setValue('hon');

    expect(input.element.value).toBe('ほn');
    expect(wrapper.emitted('update:modelValue')).toEqual([['ほn']]);
  });

  it('сохраняет незавершённое n и курсор при правке в середине', async () => {
    const wrapper = await mountSuspended(UiKanaInput);
    const input = wrapper.get('input');
    input.element.value = 'あnい';
    input.element.setSelectionRange(2, 2);
    await input.trigger('input');
    expect(input.element.value).toBe('あnい');

    input.element.value = 'あnaい';
    input.element.setSelectionRange(3, 3);

    await input.trigger('input');

    expect(input.element.value).toBe('あない');
    expect(input.element.selectionStart).toBe(2);
  });

  it('отменяет Enter во время IME-композиции и допускает его после', async () => {
    const wrapper = await mountSuspended(UiKanaInput);
    const input = wrapper.get('input').element;

    for (const isComposing of [true, false]) {
      const event = new KeyboardEvent('keydown', { key: 'Enter', isComposing, bubbles: true, cancelable: true });
      input.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(isComposing);
    }
  });
});
