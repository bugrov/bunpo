import { grammarParamsSchema } from '#shared/schemas/grammar';
import type { GrammarTheory } from '#shared/types';

export default defineGrammarHandler(async (event): Promise<GrammarTheory> => {
  await requireUserSession(event);

  const { id } = await getValidatedRouterParams(event, zodValidator(grammarParamsSchema));
  const point = (await loadGrammarPoints()).find((item) => item.id === id);

  if (!point) {
    throw createError({ statusCode: 404, statusMessage: 'Not Found', message: 'Пункт грамматики не найден' });
  }

  const { exercises: _exercises, ...theory } = point;

  return theory;
});
