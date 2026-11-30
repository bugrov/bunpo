import { grammarParamsSchema } from '#shared/schemas/grammar';
import { requireGrammarPoint } from '../../../utils/grammar';
import { getGrammarFavorite } from '../../../utils/grammarFavorites';
import { assertGrammarSession, defineGrammarHandler } from '../../../utils/grammarHandler';

export default defineGrammarHandler(async (event) => {
  const { user } = await requireUserSession(event);
  assertGrammarSession(event, user.id);
  const { id } = await getValidatedRouterParams(event, zodValidator(grammarParamsSchema));
  await requireGrammarPoint(id);

  return { favorite: await getGrammarFavorite(user.id, id) };
}, 'favorite');
