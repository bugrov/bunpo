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
    ['n5-wa-desu', 1, ['です'], '本'],
    ['n5-wa-desu', 2, ['ではありません', 'じゃないです', 'じゃない'], '学生'],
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
    ['n5-wa-desu', 'Это ручка.', 'これはぺんです'],
    ['n4-chau', 'Эту книгу я уже прочитал(а). (разг.)', 'このほんもうよんじゃった'],
  ])('«%s» принимает ответ каной на «%s»', (id, prompt, text) => {
    const exercise = points.find((point) => point.id === id)?.exercises.find((item) => item.type === 'translate' && item.prompt === prompt);
    expect(exercise && checkExercise(exercise, { type: 'translate', text })).toBe(true);
  });

  it.each(['ではありません', 'じゃありません', 'じゃないです', 'ではないです', 'じゃない'])('принимает отрицание %s', (ending) => {
    const exercise = points.find((point) => point.id === 'n5-wa-desu')?.exercises.find(
      (item) => item.type === 'translate' && item.prompt === 'Я не японец.',
    );
    expect(exercise && checkExercise(exercise, { type: 'translate', text: `わたしはにほんじん${ending}` })).toBe(true);
    expect(exercise && checkExercise(exercise, { type: 'translate', text: `わたしは日本人${ending}` })).toBe(true);
    expect(exercise && checkExercise(exercise, { type: 'translate', text: `私は日本人${ending}` })).toBe(true);
  });

  it('подсказывает лексику к вежливым просьбам в словарной форме', () => {
    const exercises = points.find((point) => point.id === 'n5-te-kudasai')?.exercises;
    for (const [index, word] of [[1, '飲む（のむ）'], [2, '閉める（しめる）'], [4, '話す（はなす）'], [5, '待つ（まつ）'], [7, '開ける（あける）']] as const) {
      const exercise = exercises?.[index];
      const hint = exercise?.type === 'translate' ? exercise.prompt : exercise && 'translation' in exercise ? exercise.translation : undefined;
      expect(hint).toContain(word);
      expect(hint).not.toMatch(/て-форм|〜てください/);
    }
  });

  it.each([
    [1, { type: 'choice', index: 1 }, { type: 'choice', index: 0 }],
    [2, { type: 'cloze', inputs: ['のんでください'] }, { type: 'cloze', inputs: ['飲んで'] }],
    [3, { type: 'cloze', inputs: ['しめてください'] }, { type: 'cloze', inputs: ['閉めて'] }],
    [4, { type: 'reorder', words: ['ここに名前を', '書いて', 'ください'] }, { type: 'reorder', words: ['ここに名前を', 'ください', '書いて'] }],
    [5, { type: 'translate', text: 'もうすこしゆっくりはなしてください' }, { type: 'translate', text: 'ゆっくり話してください' }],
    [6, { type: 'reorder', words: ['ここで', '待って', 'ください'] }, { type: 'reorder', words: ['ここで', 'ください', '待って'] }],
    [7, { type: 'reorder', words: ['日本語で', '話して', 'ください'] }, { type: 'reorder', words: ['日本語で', 'ください', '話して'] }],
    [8, { type: 'translate', text: 'まどをあけてください' }, { type: 'translate', text: '窓を開けて' }],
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
