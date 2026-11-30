import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stringify } from 'yaml';

const waDesu = {
  id: 'n5-wa-desu', title: 'AはBです', level: 'n5', register: 'polite', group: 'Копула', status: 'draft',
};
const chau = {
  id: 'n4-chau', title: '〜ちゃう', level: 'n4', register: 'casual', group: 'Разговорная речь', status: 'draft',
};
const teKudasai = {
  id: 'n5-te-kudasai', title: '〜てください', level: 'n5', register: 'polite', group: 'Форма て', status: 'draft',
};
const planned = { ...waDesu, id: 'n5-future', status: 'planned' };
const curriculumFile = 'curriculum.yaml';
const waDesuFile = 'grammar:n5:n5-wa-desu.yaml';
const readLessonFile = (file: string) => readFileSync(join(import.meta.dirname, '../../content', ...file.split(':')), 'utf-8');

const lessons = new Map([
  ['grammar:n5:n5-te-kudasai.yaml', readLessonFile('grammar:n5:n5-te-kudasai.yaml')],
  [waDesuFile, readLessonFile(waDesuFile)],
  ['grammar:n4:n4-chau.yaml', readLessonFile('grammar:n4:n4-chau.yaml')],
]);
const writeCurriculum = (...entries: (typeof waDesu)[]) => stringify({ entries });

let files: Map<string, string>;
const getKeys = vi.fn((prefix: string) => Promise.resolve([...files.keys()].filter((key) => key.startsWith(`${prefix}:`))));
const getItem = vi.fn((key: string) => Promise.resolve(files.get(key)));
const useStorage = vi.fn(() => ({ getKeys, getItem }));

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  files = new Map(lessons);
  files.set(curriculumFile, writeCurriculum(waDesu, planned, chau, teKudasai));
  vi.stubGlobal('useStorage', useStorage);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('снимок каталога грамматики', () => {
  it('сохраняет порядок и позиции учебного плана, пропуская planned без YAML', async () => {
    const { loadGrammarCatalog } = await import('../../server/utils/grammar');
    const { topics, positionById } = await loadGrammarCatalog();

    expect(useStorage).toHaveBeenCalledWith('assets:content');
    expect(topics.map(({ id }) => id)).toEqual([waDesu.id, chau.id, teKudasai.id]);
    expect([...positionById]).toEqual([[waDesu.id, 0], [chau.id, 2], [teKudasai.id, 3]]);
    expect(topics[0]).not.toHaveProperty('exercises');
  });

  it('отклоняет готовую запись без YAML и повторяет загрузку после исправления', async () => {
    files.delete(waDesuFile);
    const { loadGrammarCatalog } = await import('../../server/utils/grammar');

    await expect(loadGrammarCatalog()).rejects.toThrow(`Нет YAML для темы ${waDesu.id}`);

    files.set(waDesuFile, readLessonFile(waDesuFile));
    await expect(loadGrammarCatalog()).resolves.toMatchObject({ topics: [{ id: waDesu.id }, { id: chau.id }, { id: teKudasai.id }] });
  });

  it('отклоняет YAML, отсутствующий в учебном плане', async () => {
    files.set(curriculumFile, writeCurriculum(planned, chau, teKudasai));
    const { loadGrammarCatalog } = await import('../../server/utils/grammar');

    await expect(loadGrammarCatalog()).rejects.toThrow(`Тема ${waDesu.id} отсутствует в учебном плане`);
  });

  it.each([
    { ...waDesu, status: 'planned' },
    { ...waDesu, status: 'reviewed' },
  ])('отклоняет несовпадающий статус $status', async (entry) => {
    files.set(curriculumFile, writeCurriculum(entry, chau, teKudasai));
    const { loadGrammarCatalog } = await import('../../server/utils/grammar');

    await expect(loadGrammarCatalog()).rejects.toThrow(`YAML темы ${waDesu.id} не соответствует учебному плану`);
  });

  it('отклоняет повторяющийся ID в учебном плане', async () => {
    files.set(curriculumFile, writeCurriculum(waDesu, planned, chau, planned, teKudasai));
    const { loadGrammarCatalog } = await import('../../server/utils/grammar');

    await expect(loadGrammarCatalog()).rejects.toThrow(`Дублируется id темы в учебном плане: ${planned.id}`);
  });

  it('отклоняет повторяющийся ID в YAML уроков', async () => {
    files.set('grammar:n5:duplicate.yaml', readLessonFile(waDesuFile));
    const { loadGrammarCatalog } = await import('../../server/utils/grammar');

    await expect(loadGrammarCatalog()).rejects.toThrow(`Дублируется id пункта грамматики: ${waDesu.id}`);
  });

  it('переиспользует одну загрузку для одновременных и последующих вызовов', async () => {
    const { loadGrammarCatalog } = await import('../../server/utils/grammar');
    const first = loadGrammarCatalog();

    expect(loadGrammarCatalog()).toBe(first);
    await first;
    expect(loadGrammarCatalog()).toBe(first);
    expect(getKeys).toHaveBeenCalledTimes(1);
    expect(getItem).toHaveBeenCalledTimes(4);
  });

  it('проверяет структуру curriculum и перечитывает его после ошибки', async () => {
    files.set(curriculumFile, 'entries: []');
    const { loadGrammarCatalog } = await import('../../server/utils/grammar');

    await expect(loadGrammarCatalog()).rejects.toMatchObject({ name: 'ZodError' });

    files.set(curriculumFile, writeCurriculum(waDesu, planned, chau, teKudasai));
    await expect(loadGrammarCatalog()).resolves.toMatchObject({ topics: [{ id: waDesu.id }, { id: chau.id }, { id: teKudasai.id }] });
  });
});
