import { z } from 'zod';

export const PROGRESS_BODY_BYTES = 16 * 1024;
export const ANSWER_TEXT_LIMIT = 512;
export const ANSWER_ITEMS_LIMIT = 32;

const counter = z.number().int().min(0).max(2_147_483_647);
const inputText = z.string().min(1).max(ANSWER_TEXT_LIMIT);

export const progressGenerationSchema = z.strictObject({ generation: counter });
export const attemptParamsSchema = z.strictObject({ attemptId: z.uuid() });
export const reviewRuleSchema = z.strictObject({});

export const attemptStartSchema = z.discriminatedUnion('mode', [
  z.strictObject({ generation: counter, mode: z.literal('lesson') }),
  z.strictObject({ generation: counter, mode: z.literal('manual') }),
  z.strictObject({ generation: counter, mode: z.literal('review'), reviewRevision: counter }),
]);

export const exerciseAnswerSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('choice'), index: z.number().int().min(0).max(4) }),
  z.strictObject({ type: z.literal('cloze'), inputs: z.array(inputText).min(1).max(ANSWER_ITEMS_LIMIT) }),
  z.strictObject({ type: z.literal('reorder'), words: z.array(inputText).min(2).max(ANSWER_ITEMS_LIMIT) }),
  z.strictObject({ type: z.literal('translate'), text: inputText }),
]);

export const attemptAnswerSchema = z.strictObject({
  requestId: z.uuid(),
  step: counter,
  answer: exerciseAnswerSchema,
});
