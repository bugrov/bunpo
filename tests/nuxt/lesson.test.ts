import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime';
import { flushPromises } from '@vue/test-utils';
import type { VueWrapper } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { ExerciseChoice, LessonFlow, LessonPage, LessonPractice, UiKanaInput } from '#components';
import type { GrammarPoint } from '#shared/types';

const { mockRoute } = vi.hoisted(() => ({ mockRoute: vi.fn() }));
mockNuxtImport('useRoute', () => mockRoute);

const point: GrammarPoint = {
  id: 'n5-test',
  level: 'n5',
  status: 'draft',
  register: 'neutral',
  tags: [],
  title: 'Тест',
  summary: 'Краткое правило',
  formation: ['Форма'],
  explanation: 'Правило для теста',
  examples: [],
  dialogues: [],
  pitfalls: [],
  related: [],
  prerequisites: [],
  exercises: Array.from({ length: 6 }, (_, index) => ({
    type: 'choice',
    prompt: `Задание ${String(index + 1)}`,
    options: ['Да', 'Нет'],
    answerIndex: 0,
  })),
};

const buttonWithText = (wrapper: Pick<VueWrapper, 'findAll'>, text: string) => {
  const button = wrapper.findAll('button').find((item) => item.text() === text);

  if (!button) {
    throw new Error(`Кнопка «${text}» не найдена`);
  }

  return button;
};

describe('LessonPage', () => {
  it('при смене ID показывает теорию новой темы вместо прежнего мини-теста', async () => {
    const other = { ...point, id: 'n5-other', title: 'Другая тема' };
    registerEndpoint('/api/grammar/n5-test', () => point);
    registerEndpoint('/api/grammar/n5-other', () => other);
    const route = reactive({ params: { id: point.id } });
    mockRoute.mockReturnValue(route);

    const wrapper = await mountSuspended(LessonPage);
    await flushPromises();
    await buttonWithText(wrapper, 'Начать практику').trigger('click');
    expect(wrapper.find('progress').exists()).toBe(true);

    route.params.id = other.id;
    await vi.waitFor(() => {
      expect(wrapper.get('h1').text()).toBe(other.title);
    });
    expect(wrapper.find('progress').exists()).toBe(false);
    expect(buttonWithText(wrapper, 'Начать практику').exists()).toBe(true);
  });
});

describe('LessonFlow', () => {
  it('сохраняет выбор, обратную связь и очередь при просмотре правила, сбрасывает мини-тест при повторе', async () => {
    const wrapper = await mountSuspended(LessonFlow, { props: { point } });
    const click = (text: string) => buttonWithText(wrapper, text).trigger('click');

    await click('Начать практику');
    expect(wrapper.emitted('theoryCompleted')).toHaveLength(1);
    expect(wrapper.get('progress').attributes('max')).toBe('5');
    const firstPrompt = wrapper.get('legend').text();

    await click('Нет');
    await click('Показать правило');
    expect(wrapper.text()).toContain('Правило для теста');
    await click('Скрыть правило');
    expect(wrapper.get('legend').text()).toBe(firstPrompt);
    expect(buttonWithText(wrapper, 'Нет').attributes('aria-pressed')).toBe('true');

    await wrapper.get('form').trigger('submit');
    expect(wrapper.get('[role="status"]').text()).toContain('Неверно');
    await click('Показать правило');
    expect(wrapper.get('[role="status"]').text()).toContain('Неверно');
    await wrapper.get('form').trigger('submit');
    for (let i = 0; i < 4; i += 1) {
      expect(wrapper.get('legend').text()).not.toBe(firstPrompt);
      await click('Да');
      await wrapper.get('form').trigger('submit');
      await wrapper.get('form').trigger('submit');
    }

    expect(wrapper.get('legend').text()).toBe(firstPrompt);
    await click('Да');
    await wrapper.get('form').trigger('submit');
    await wrapper.get('form').trigger('submit');
    expect(wrapper.text()).toContain('Тема пройдена');
    expect(wrapper.text()).toContain('4 из 5');

    await click('Пройти заново');
    expect(wrapper.emitted('theoryCompleted')).toHaveLength(1);
    expect(wrapper.get('progress').attributes('value')).toBe('0');
    expect(wrapper.text()).not.toContain('Правило для теста');
    expect(buttonWithText(wrapper, 'Показать правило').attributes('aria-expanded')).toBe('false');
  });
});

describe('ExerciseChoice', () => {
  it('перемешивает варианты и сохраняет исходный индекс ответа', async () => {
    const rng = vi.spyOn(Math, 'random').mockReturnValue(0.99);

    try {
      const wrapper = await mountSuspended(ExerciseChoice, {
        props: { exercise: { type: 'choice', prompt: 'Вариант', options: ['Да', 'Нет'], answerIndex: 0 }, revealed: false },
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

  it.each(['hon', 'ほん', '本'])('принимает «%s» в переводе и пропуске', async (answer) => {
    const wrapper = await mountSuspended(LessonPractice, {
      props: {
        exercises: [
          { type: 'translate', prompt: 'Книга', answers: ['ほん', '本'] },
          { type: 'cloze', text: '{{ほん|本}}です。', translation: 'Это книга.' },
        ],
      },
    });
    const form = wrapper.get('form');

    for (let i = 0; i < 2; i += 1) {
      await wrapper.get('input').setValue(answer);
      await form.trigger('submit');
      expect(wrapper.get('[role="status"]').text()).toBe('Верно!');
      await form.trigger('submit');
    }

    expect(wrapper.emitted('finished')?.[0]?.[0]).toMatchObject({ firstTryCorrect: 2, mistakes: 0 });
  });
});
