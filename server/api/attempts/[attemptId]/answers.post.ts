import { attemptAnswerSchema, attemptParamsSchema } from '#shared/schemas/progress';
import { toAttemptAnswerDto } from '../../../utils/progressDto';
import { defineProgressHandler, PROGRESS_BODY_BYTES } from '../../../utils/progressHandler';
import { submitAttemptAnswer } from '../../../utils/reviewAttempts';

export default defineProgressHandler(async (event) => {
  const { user } = await requireUserSession(event);
  const { attemptId } = await getValidatedRouterParams(event, zodValidator(attemptParamsSchema));
  const input = await readValidatedJsonBody(event, attemptAnswerSchema, PROGRESS_BODY_BYTES);

  return toAttemptAnswerDto(await submitAttemptAnswer(user.id, attemptId, input));
});
