import { grammarFavoriteSchema, grammarParamsSchema } from '#shared/schemas/grammar';
import { requireGrammarPoint } from '../../../utils/grammar';
import { setGrammarFavorite } from '../../../utils/grammarFavorites';
import { assertGrammarSession, defineGrammarHandler } from '../../../utils/grammarHandler';
import { bufferLimitedRequestBody, readValidatedJsonBody } from '../../../utils/readJsonBody';

const FAVORITE_BODY_BYTES = 1024;

export default defineGrammarHandler(async (event) => {
  await bufferLimitedRequestBody(event, FAVORITE_BODY_BYTES);
  const { user } = await requireUserSession(event);
  assertGrammarSession(event, user.id);
  const { id } = await getValidatedRouterParams(event, zodValidator(grammarParamsSchema));
  const { favorite } = await readValidatedJsonBody(event, grammarFavoriteSchema, FAVORITE_BODY_BYTES);
  await requireGrammarPoint(id);
  await setGrammarFavorite(user.id, id, favorite);

  return { favorite };
}, 'favorite');
