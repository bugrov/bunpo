import { grammarParamsSchema } from '#shared/schemas/grammar';
import { attemptStartSchema } from '#shared/schemas/progress';
import { requireGrammarPoint } from '../../../utils/grammar';
import { toAttemptTurnDto } from '../../../utils/progressDto';
import { defineProgressHandler, PROGRESS_BODY_BYTES } from '../../../utils/progressHandler';
import { startAttempt } from '../../../utils/reviewAttempts';

export default defineProgressHandler(async (event) => {
  const { user } = await requireUserSession(event);
  const { id } = await getValidatedRouterParams(event, zodValidator(grammarParamsSchema));
  const input = await readValidatedJsonBody(event, attemptStartSchema, PROGRESS_BODY_BYTES);
  const point = await requireGrammarPoint(id);
  const { created, turn } = await startAttempt(user.id, point, input);
  setResponseStatus(event, created ? 201 : 200);

  return toAttemptTurnDto(turn);
});
