import { grammarParamsSchema } from '#shared/schemas/grammar';
import { progressGenerationSchema } from '#shared/schemas/progress';
import { requireGrammarPoint } from '../../utils/grammar';
import { resetProgress } from '../../utils/progress';
import { defineProgressHandler, PROGRESS_BODY_BYTES } from '../../utils/progressHandler';

export default defineProgressHandler(async (event) => {
  const { user } = await requireUserSession(event);
  const { id } = await getValidatedRouterParams(event, zodValidator(grammarParamsSchema));
  const { generation } = await readValidatedJsonBody(event, progressGenerationSchema, PROGRESS_BODY_BYTES);
  await requireGrammarPoint(id);
  await resetProgress(user.id, id, generation);

  sendNoContent(event, 204);
});
