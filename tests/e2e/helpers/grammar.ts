import type { CatalogTopicProgress, GrammarCatalogResponse, GrammarSummary } from '../../../shared/types';

export const grammarCatalog = (
  topics: GrammarSummary[],
  progress: Partial<Record<string, CatalogTopicProgress>> | null = {},
): GrammarCatalogResponse => ({
  items: topics.map((topic) => ({ topic, progress: progress?.[topic.id] ?? null, favorite: false })),
  total: topics.length,
  hasMore: false,
  nextCursor: null,
  availability: { progress: progress !== null, favorites: true },
});
