import { grammarParamsSchema } from '#shared/schemas/grammar';
import { progressGenerationSchema } from '#shared/schemas/progress';
import { requireGrammarPoint } from '../../../utils/grammar';
import { completeTheory } from '../../../utils/progress';
import { toTopicProgressDto } from '../../../utils/progressDto';
import { defineProgressHandler, PROGRESS_BODY_BYTES } from '../../../utils/progressHandler';

export default defineProgressHandler(async (event) => {
  const { user } = await requireUserSession(event);
  const { id } = await getValidatedRouterParams(event, zodValidator(grammarParamsSchema));
  const { generation } = await readValidatedJsonBody(event, progressGenerationSchema, PROGRESS_BODY_BYTES);
  await requireGrammarPoint(id);

  return toTopicProgressDto(await completeTheory(user.id, id, generation));
});
