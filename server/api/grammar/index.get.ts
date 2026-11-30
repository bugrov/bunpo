import { grammarCatalogQuerySchema } from '#shared/schemas/grammar';
import type { GrammarCatalogResponse } from '#shared/types';
import { getStudyStatus } from '#shared/utils/studyStatus';
import { loadGrammarCatalog } from '../../utils/grammar';
import { getGrammarFavoriteIds } from '../../utils/grammarFavorites';
import { assertGrammarSession, defineGrammarHandler } from '../../utils/grammarHandler';
import { getCatalogProgress } from '../../utils/progress';

const PAGE_SIZE = 20;
const PERSONAL_DATA_TIMEOUT_MS = 3000;

const readCatalogSource = async <T>(message: string, load: () => Promise<T>): Promise<T | null> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => {
      resolve(null);
    }, PERSONAL_DATA_TIMEOUT_MS);
  });
  try {
    return await Promise.race([load(), timeout]);
  } catch {
    console.error(message);

    return null;
  } finally {
    clearTimeout(timer);
  }
};

export default defineGrammarHandler(async (event): Promise<GrammarCatalogResponse> => {
  const { user } = await requireUserSession(event);
  assertGrammarSession(event, user.id);
  const { level, studyStatus, favoritesOnly, after } = await getValidatedQuery(event, zodValidator(grammarCatalogQuerySchema));
  const { topics, positionById } = await loadGrammarCatalog();
  const afterPosition = after ? positionById.get(after) : -1;
  if (afterPosition === undefined) {
    throw createError({ statusCode: 409 });
  }

  const [progress, favorites] = await Promise.all([
    readCatalogSource('Не удалось загрузить прогресс для каталога', () => getCatalogProgress(user.id)),
    readCatalogSource('Не удалось загрузить избранное для каталога', () => getGrammarFavoriteIds(user.id)),
  ]);
  const matching = topics.filter((topic) => (
    (!level || topic.level === level)
    && (!studyStatus || !progress || getStudyStatus(progress.get(topic.id)) === studyStatus)
    && (!favoritesOnly || !favorites || favorites.has(topic.id))
  ));
  const remaining = matching.filter(({ id }) => (positionById.get(id) ?? -1) > afterPosition);
  const items = remaining.slice(0, PAGE_SIZE).map((topic) => ({
    topic,
    progress: progress?.get(topic.id) ?? null,
    favorite: favorites?.has(topic.id) ?? null,
  }));
  const hasMore = remaining.length > PAGE_SIZE;

  return {
    items,
    total: matching.length,
    hasMore,
    nextCursor: hasMore ? items.at(-1)?.topic.id ?? null : null,
    availability: { progress: progress !== null, favorites: favorites !== null },
  };
}, 'catalog');
