import type { AttemptAnswerDto, AttemptTurnDto, ExercisePrompt, ProgressDto, TopicProgressDto } from '../../shared/types';
import { parseCloze } from '../../shared/utils/cloze';
import type { AttemptAnswer, AttemptTurn, TopicProgress } from '../types';
import type { getProgress } from './progress';

const toExercisePrompt = ({ exercise, reorderOrder }: AttemptTurn): ExercisePrompt => {
  switch (exercise.type) {
    case 'choice':
      return { type: exercise.type, prompt: exercise.prompt, options: exercise.options };
    case 'cloze':
      return {
        type: exercise.type,
        translation: exercise.translation,
        segments: parseCloze(exercise.text).map((segment) => segment.kind === 'blank' ? { kind: 'blank' } : segment),
      };
    case 'reorder': {
      if (reorderOrder?.length !== exercise.words.length) {
        throw new Error('У задания нет перемешанного порядка слов');
      }
      const words = reorderOrder.map((index) => {
        const word = exercise.words[index];
        if (word === undefined) {
          throw new Error('Слово отсутствует в наборе задания');
        }

        return word;
      });

      return { type: exercise.type, translation: exercise.translation, words };
    }
    case 'translate':
      return { type: exercise.type, prompt: exercise.prompt };
  }
};

export const toAttemptTurnDto = (turn: AttemptTurn): AttemptTurnDto => ({
  attemptId: turn.attemptId,
  step: turn.step,
  total: turn.total,
  solved: turn.solved,
  exercise: toExercisePrompt(turn),
});

export const toAttemptAnswerDto = (answer: AttemptAnswer): AttemptAnswerDto => ({
  feedback: answer.feedback,
  next: answer.next ? toAttemptTurnDto(answer.next) : null,
  result: answer.result,
  dueAt: answer.dueAt?.toISOString() ?? null,
});

export const toTopicProgressDto = (progress: TopicProgress): TopicProgressDto => ({
  generation: progress.generation,
  due: progress.due,
  theoryCompletedAt: progress.theoryCompletedAt?.toISOString() ?? null,
  passedAt: progress.passedAt?.toISOString() ?? null,
  dueAt: progress.dueAt?.toISOString() ?? null,
});

export const toProgressDto = (progress: Awaited<ReturnType<typeof getProgress>>): ProgressDto => ({
  counts: progress.counts,
  topics: Object.fromEntries(Object.entries(progress.topics).map(([id, topic]) => [id, toTopicProgressDto(topic)])),
  dueTopics: progress.dueTopics.map(({ dueAt, ...item }) => ({ ...item, dueAt: dueAt.toISOString() })),
  nextReview: progress.nextReview ? { topic: progress.nextReview.topic, dueAt: progress.nextReview.dueAt.toISOString() } : null,
});
