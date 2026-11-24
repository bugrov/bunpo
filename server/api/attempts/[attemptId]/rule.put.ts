import { attemptParamsSchema, reviewRuleSchema } from '#shared/schemas/progress';
import { defineProgressHandler, PROGRESS_BODY_BYTES } from '../../../utils/progressHandler';
import { markReviewRuleViewed } from '../../../utils/reviewAttempts';

export default defineProgressHandler(async (event) => {
  const { user } = await requireUserSession(event);
  const { attemptId } = await getValidatedRouterParams(event, zodValidator(attemptParamsSchema));
  await readValidatedJsonBody(event, reviewRuleSchema, PROGRESS_BODY_BYTES);

  return markReviewRuleViewed(user.id, attemptId);
});
