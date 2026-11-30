import { and, eq } from 'drizzle-orm';
import { grammarFavorites } from '../db/schema';
import { useDb } from './db';

const favoriteOwner = (userId: string, grammarId: string) => and(
  eq(grammarFavorites.userId, userId),
  eq(grammarFavorites.grammarId, grammarId),
);

export const getGrammarFavoriteIds = async (userId: string): Promise<Set<string>> => {
  const rows = await useDb().select({ grammarId: grammarFavorites.grammarId }).from(grammarFavorites)
    .where(eq(grammarFavorites.userId, userId));

  return new Set(rows.map(({ grammarId }) => grammarId));
};

export const getGrammarFavorite = async (userId: string, grammarId: string): Promise<boolean> => {
  const [row] = await useDb().select({ grammarId: grammarFavorites.grammarId }).from(grammarFavorites)
    .where(favoriteOwner(userId, grammarId)).limit(1);

  return row !== undefined;
};

export const setGrammarFavorite = async (userId: string, grammarId: string, favorite: boolean): Promise<void> => {
  const db = useDb();
  if (favorite) {
    await db.insert(grammarFavorites).values({ userId, grammarId })
      .onConflictDoNothing({ target: [grammarFavorites.userId, grammarFavorites.grammarId] });
  } else {
    await db.delete(grammarFavorites).where(favoriteOwner(userId, grammarId));
  }
};
