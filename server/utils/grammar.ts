import { parse } from 'yaml';
import { curriculumSchema } from '#shared/schemas/curriculum';
import { parseGrammarYaml } from '#shared/utils/grammarYaml';
import type { CurriculumEntry, GrammarPoint, GrammarSummary } from '#shared/types';
import type { GrammarCatalogSnapshot } from '../types';

let cache: Promise<GrammarPoint[]> | undefined;
let catalogCache: Promise<GrammarCatalogSnapshot> | undefined;

const readGrammarPoints = async (): Promise<GrammarPoint[]> => {
  const storage = useStorage('assets:content');
  const keys = (await storage.getKeys('grammar')).filter((key) => key.endsWith('.yaml'));

  const points = await Promise.all(
    keys.map(async (key) => {
      const source = await storage.getItem<string>(key);

      if (typeof source !== 'string') {
        throw new TypeError(`Файл контента ${key} не прочитан как текст`);
      }

      return parseGrammarYaml(source);
    }),
  );
  const duplicate = points.find((point, index) => points.findIndex((other) => other.id === point.id) !== index);

  if (duplicate) {
    throw new Error(`Дублируется id пункта грамматики: ${duplicate.id}`);
  }

  return points;
};

// Кэшируем разобранные YAML в production. Проверка сессии и выдача ответа остаются в обработчиках.
export const loadGrammarPoints = (): Promise<GrammarPoint[]> => {
  if (import.meta.dev) {
    return readGrammarPoints();
  }

  // Отказ не кэшируем: после исправления контента следующий запрос должен пройти.
  cache ??= readGrammarPoints().catch((error: unknown) => {
    cache = undefined;
    throw error;
  });

  return cache;
};

export const toGrammarSummary = ({ id, level, register, status, title, summary }: GrammarPoint): GrammarSummary => ({
  id, level, register, status, title, summary,
});

const buildGrammarCatalog = (entries: CurriculumEntry[], points: GrammarPoint[]): GrammarCatalogSnapshot => {
  const pointsById = new Map(points.map((point) => [point.id, point]));
  const seenIds = new Set<string>();
  const positionById = new Map<string, number>();
  const topics: GrammarSummary[] = [];

  for (const [position, entry] of entries.entries()) {
    if (seenIds.has(entry.id)) {
      throw new Error(`Дублируется id темы в учебном плане: ${entry.id}`);
    }
    seenIds.add(entry.id);

    const point = pointsById.get(entry.id);
    if (!point) {
      if (entry.status !== 'planned') {
        throw new Error(`Нет YAML для темы ${entry.id}`);
      }
      continue;
    }
    if (entry.level !== point.level || entry.register !== point.register || entry.status !== point.status) {
      throw new Error(`YAML темы ${entry.id} не соответствует учебному плану`);
    }

    positionById.set(entry.id, position);
    topics.push(toGrammarSummary(point));
  }

  const orphan = points.find(({ id }) => !seenIds.has(id));
  if (orphan) {
    throw new Error(`Тема ${orphan.id} отсутствует в учебном плане`);
  }

  return { topics, positionById };
};

const readGrammarCatalog = async (): Promise<GrammarCatalogSnapshot> => {
  const source = await useStorage('assets:content').getItem<string>('curriculum.yaml');
  if (typeof source !== 'string') {
    throw new TypeError('Файл curriculum.yaml не прочитан как текст');
  }
  const { entries } = curriculumSchema.parse(parse(source));
  const loadingPoints = loadGrammarPoints();
  const points = await loadingPoints;

  try {
    return buildGrammarCatalog(entries, points);
  } catch (error) {
    // После расхождения с перечнем повторная загрузка должна перечитать и уроки.
    if (cache === loadingPoints) {
      cache = undefined;
    }
    throw error;
  }
};

export const loadGrammarCatalog = (): Promise<GrammarCatalogSnapshot> => {
  catalogCache ??= readGrammarCatalog().catch((error: unknown) => {
    catalogCache = undefined;
    throw error;
  });

  return catalogCache;
};

export const requireGrammarPoint = async (id: string) => {
  const point = (await loadGrammarPoints()).find((item) => item.id === id);
  if (!point) {
    throw createError({ statusCode: 404, message: 'Пункт грамматики не найден' });
  }

  return point;
};
