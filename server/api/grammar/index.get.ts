import { LEVELS } from '#shared/schemas/grammar';
import { toGrammarSummary } from '../../utils/grammar';

export default defineGrammarHandler(async (event) => {
  await requireUserSession(event);

  const points = await loadGrammarPoints();

  return points
    .map(toGrammarSummary)
    .sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level) || Number(a.id > b.id) - Number(a.id < b.id));
});
