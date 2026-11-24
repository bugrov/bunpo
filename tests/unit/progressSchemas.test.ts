import { describe, expect, it } from 'vitest';
import { attemptAnswerSchema, attemptStartSchema, progressGenerationSchema, reviewRuleSchema } from '../../shared/schemas/progress';

const requestId = 'a35a17de-9e91-44aa-b39e-d3ca7270ea8c';

describe('ввод API прогресса', () => {
  it('принимает ревизию только в режиме повторения', () => {
    expect(attemptStartSchema.safeParse({ mode: 'review', generation: 0, reviewRevision: 1 }).success).toBe(true);
    expect(attemptStartSchema.safeParse({ mode: 'review', generation: 0 }).success).toBe(false);
    expect(attemptStartSchema.safeParse({ mode: 'manual', generation: 0, reviewRevision: 1 }).success).toBe(false);
    expect(attemptStartSchema.safeParse({ mode: 'lesson', generation: '0' }).success).toBe(false);
  });

  it('отклоняет результат и владельца из тела запроса', () => {
    const input = { requestId, step: 1, answer: { type: 'choice', index: 0 } };
    expect(attemptAnswerSchema.safeParse(input).success).toBe(true);
    expect(attemptAnswerSchema.safeParse({ ...input, passed: true }).success).toBe(false);
    expect(attemptAnswerSchema.safeParse({ ...input, answer: { ...input.answer, correct: true } }).success).toBe(false);
    expect(progressGenerationSchema.safeParse({ generation: 1, userId: requestId }).success).toBe(false);
    expect(reviewRuleSchema.safeParse({ ruleViewed: false }).success).toBe(false);
  });

  it('отклоняет слишком длинный ввод и номера шагов вне диапазона', () => {
    expect(attemptAnswerSchema.safeParse({ requestId, step: 1, answer: { type: 'translate', text: 'あ'.repeat(513) } }).success).toBe(false);
    expect(attemptAnswerSchema.safeParse({ requestId, step: -1, answer: { type: 'choice', index: 0 } }).success).toBe(false);
    expect(attemptAnswerSchema.safeParse({ requestId: 'bad', step: 1, answer: { type: 'choice', index: 0 } }).success).toBe(false);
  });
});
