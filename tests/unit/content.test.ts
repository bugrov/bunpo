import { readdirSync, readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkExercise } from '../../shared/utils/answer';
import { parseCloze } from '../../shared/utils/cloze';
import { parseGrammarYaml } from '../../shared/utils/grammarYaml';
import type { ExerciseAnswer, GrammarPoint } from '../../shared/types';

const contentDir = join(import.meta.dirname, '../../content/grammar');

const listFiles = (dir: string): string[] => {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);

    return entry.isDirectory() ? listFiles(path) : [path];
  });
};

const files = listFiles(contentDir).filter((path) => path.endsWith('.yaml'));
const loaded = files.map((file) => {
  return { file, point: parseGrammarYaml(readFileSync(file, 'utf-8')) };
});
const points: GrammarPoint[] = loaded.map((item) => item.point);
const ids = new Set(points.map((point) => point.id));

const hasCycle = (): boolean => {
  const state = new Map<string, 'visiting' | 'done'>();
  const byId = new Map(points.map((point) => [point.id, point]));

  const visit = (id: string): boolean => {
    if (state.get(id) === 'done') {
      return false;
    }

    if (state.get(id) === 'visiting') {
      return true;
    }

    state.set(id, 'visiting');
    const cyclic = (byId.get(id)?.prerequisites ?? []).some(visit);

    state.set(id, 'done');

    return cyclic;
  };

  return points.some((point) => visit(point.id));
};

describe('контент грамматики', () => {
  it('есть хотя бы 3 пункта', () => {
    expect(files.length).toBeGreaterThanOrEqual(3);
  });

  it('id уникальны', () => {
    expect(ids.size).toBe(points.length);
  });

  it.each(points)('$id: каждое cloze содержит ровно один пропуск', ({ exercises }) => {
    for (const exercise of exercises) {
      if (exercise.type === 'cloze') {
        const blanks = parseCloze(exercise.text).filter(({ kind }) => kind === 'blank');
        expect(blanks, exercise.text).toHaveLength(1);
      }
    }
  });

  it.each([
    ['n5-wa-desu', 1, ['は'], 'わ'],
    ['n5-wa-desu', 4, ['です'], 'でした'],
    ['n5-copula-negative-past', 4, ['じゃなかったです', 'ではなかったです', 'じゃありませんでした', 'ではありませんでした'], 'じゃないです'],
    ['n4-chau', 2, ['忘れちゃった', 'わすれちゃった'], '忘れ'],
    ['n4-chau', 5, ['落としちゃった', 'おとしちゃった'], '落とし'],
  ] as const)('%s: cloze с индексом %i проверяет грамматическую форму', (id, index, answers, wrong) => {
    const exercise = points.find((point) => point.id === id)?.exercises[index];
    for (const answer of answers) {
      expect(exercise && checkExercise(exercise, { type: 'cloze', inputs: [answer] })).toBe(true);
    }
    expect(exercise && checkExercise(exercise, { type: 'cloze', inputs: [wrong] })).toBe(false);
  });

  it.each([
    ['n5-wa-desu', 'Сообщите вежливо «На обед карри».', 'おひるはカレーです'],
    ['n4-chau', 'Эту книгу я уже прочитал(а). (разг.)', 'このほんもうよんじゃった'],
  ])('«%s» принимает ответ каной на «%s»', (id, prompt, text) => {
    const exercise = points.find((point) => point.id === id)?.exercises.find((item) => item.type === 'translate' && item.prompt.startsWith(prompt));
    expect(exercise && checkExercise(exercise, { type: 'translate', text })).toBe(true);
  });

  it.each(['ではありませんでした', 'じゃありませんでした', 'じゃなかったです', 'ではなかったです'])('принимает вежливое отрицание в прошлом %s', (ending) => {
    const exercise = points.find((point) => point.id === 'n5-copula-negative-past')?.exercises.find(
      (item) => item.type === 'translate' && item.prompt.startsWith('Скажите вежливо «В прошлом году я не был(а) студентом».'),
    );
    expect(exercise && checkExercise(exercise, { type: 'translate', text: `きょねんはがくせい${ending}` })).toBe(true);
    expect(exercise && checkExercise(exercise, { type: 'translate', text: `去年は学生${ending}` })).toBe(true);
  });

  it('подсказывает лексику к вежливым просьбам в словарной форме', () => {
    const exercises = points.find((point) => point.id === 'n5-te-kudasai')?.exercises;
    for (const [index, word] of [[0, '待つ（まつ）'], [1, '話す（はなす）'], [2, '閉める（しめる）'], [5, '開ける（あける）'], [6, '飲む（のむ）'], [7, '言う（いう）']] as const) {
      const exercise = exercises?.[index];
      const text = exercise && ('prompt' in exercise ? exercise.prompt : exercise.translation);
      const vocabulary = text?.split(' Слова: ')[1];
      expect(vocabulary).toContain(word);
      expect(vocabulary).not.toMatch(/て-форм|(?:て|で)ください/);
    }
  });

  it.each([
    [1, { type: 'choice', index: 1 }, { type: 'choice', index: 0 }],
    [2, { type: 'choice', index: 2 }, { type: 'choice', index: 0 }],
    [3, { type: 'cloze', inputs: ['ください'] }, { type: 'cloze', inputs: ['閉めてください'] }],
    [4, { type: 'reorder', words: ['少し', '待って', 'ください。'] }, { type: 'reorder', words: ['少し', 'ください。', '待って'] }],
    [5, { type: 'choice', index: 1 }, { type: 'choice', index: 0 }],
    [6, { type: 'translate', text: 'まどをあけてください' }, { type: 'translate', text: '窓を開けて' }],
    [7, { type: 'choice', index: 1 }, { type: 'choice', index: 2 }],
    [8, { type: 'translate', text: 'もういちどいってください' }, { type: 'translate', text: 'もう一度言って' }],
  ] satisfies [number, ExerciseAnswer, ExerciseAnswer][])('〜てください, задание %i: принимает просьбу и отклоняет неверный ответ', (number, valid, invalid) => {
    const exercise = points.find((point) => point.id === 'n5-te-kudasai')?.exercises[number - 1];
    expect(exercise && checkExercise(exercise, valid)).toBe(true);
    expect(exercise && checkExercise(exercise, invalid)).toBe(false);
  });

  it.each(loaded.map((item) => [basename(item.file), item] as const))('%s: имя файла и папка соответствуют id и уровню', (_name, item) => {
    expect(basename(item.file)).toBe(`${item.point.id}.yaml`);
    expect(basename(dirname(item.file))).toBe(item.point.level);
  });

  it.each(loaded.map((item) => [item.point.id, item.point] as const))('%s: related и prerequisites ссылаются на существующие пункты', (_id, point) => {
    for (const ref of [...point.related, ...point.prerequisites]) {
      expect(ids.has(ref), `${point.id} ссылается на несуществующий ${ref}`).toBe(true);
      expect(ref).not.toBe(point.id);
    }
  });

  it('prerequisites не образуют циклов', () => {
    expect(hasCycle()).toBe(false);
  });
});
