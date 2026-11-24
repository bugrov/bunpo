import { loadGrammarPoints, toGrammarSummary } from '../../utils/grammar';
import { getProgress } from '../../utils/progress';
import { toProgressDto } from '../../utils/progressDto';
import { defineProgressHandler } from '../../utils/progressHandler';

export default defineProgressHandler(async (event) => {
  const { user } = await requireUserSession(event);
  const topics = (await loadGrammarPoints()).map(toGrammarSummary);

  return toProgressDto(await getProgress(user.id, topics));
});
