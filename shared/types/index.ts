import type { z } from 'zod';
import type { curriculumEntrySchema } from '../schemas/curriculum';
import type { exerciseSchema, grammarPointSchema } from '../schemas/grammar';

export type CurriculumEntry = z.infer<typeof curriculumEntrySchema>;
export type GrammarPoint = z.infer<typeof grammarPointSchema>;
export type Exercise = z.infer<typeof exerciseSchema>;

// Краткие данные темы для списков (то, что отдаёт GET /api/grammar).
export type GrammarSummary = Pick<GrammarPoint, 'id' | 'level' | 'register' | 'status' | 'title' | 'summary'>;

export interface FuriganaSegment {
  text: string;
  reading?: string | undefined;
}

// Часть текста упражнения cloze: обычный текст (с разметкой фуриганы) или пропуск с допустимыми ответами.
export type ClozeSegment = { kind: 'text'; text: string } | { kind: 'blank'; answers: string[] };

// Ответ пользователя; тип совпадает с типом упражнения.
export type ExerciseAnswer =
  | { type: 'choice'; index: number }
  | { type: 'cloze'; inputs: string[] }
  | { type: 'reorder'; words: string[] }
  | { type: 'translate'; text: string };

// Генератор случайных чисел в диапазоне [0, 1); подменяется в тестах для детерминизма.
export type Rng = () => number;

// Оценка урока для FSRS.
export type LessonGrade = 'good' | 'hard' | 'again';

export interface QueuedExercise {
  // Номер упражнения в уроке (не меняется при возврате в конец очереди).
  index: number;
  exercise: Exercise;
}

export interface LessonSession {
  // Очередь: первое упражнение текущее, неверно решённые уходят в конец.
  queue: QueuedExercise[];
  total: number;
  // Результат первой попытки по номеру упражнения: true верно, false неверно.
  firstAttempt: Record<number, boolean>;
}

export interface LessonResult {
  total: number;
  firstTryCorrect: number;
  mistakes: number;
  // Доля верных с первой попытки от 0 до 1.
  accuracy: number;
  passed: boolean;
  grade: LessonGrade;
}
