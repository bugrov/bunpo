import type { z } from 'zod';
import type { curriculumEntrySchema } from '../schemas/curriculum';
import type { exerciseSchema, grammarCatalogQuerySchema, grammarPointSchema, studyStatusSchema } from '../schemas/grammar';
import type { attemptAnswerSchema, attemptStartSchema, exerciseAnswerSchema } from '../schemas/progress';

export type CurriculumEntry = z.infer<typeof curriculumEntrySchema>;
export type GrammarPoint = z.infer<typeof grammarPointSchema>;
export type Exercise = z.infer<typeof exerciseSchema>;

// Краткие данные темы для списков.
export type GrammarSummary = Pick<GrammarPoint, 'id' | 'level' | 'register' | 'status' | 'title' | 'summary'>;
export type GrammarTheory = Omit<GrammarPoint, 'exercises'>;

export interface FuriganaSegment {
  text: string;
  reading?: string | undefined;
}

// Часть текста упражнения cloze: обычный текст (с разметкой фуриганы) или пропуск с допустимыми ответами.
export type ClozeSegment = { kind: 'text'; text: string } | { kind: 'blank'; answers: string[] };

// Ответ пользователя; тип совпадает с типом упражнения.
export type ExerciseAnswer = z.infer<typeof exerciseAnswerSchema>;
export type AttemptStart = z.infer<typeof attemptStartSchema>;
export type AttemptSubmission = z.infer<typeof attemptAnswerSchema>;

export type ProgressErrorCode = 'not-found' | 'invalid-answer' | 'state-changed' | 'content-changed' | 'step-changed';

export interface TopicProgressDto {
  theoryCompletedAt: string | null;
  passedAt: string | null;
  dueAt: string | null;
  due: boolean;
  generation: number;
}

export type StudyStatus = z.infer<typeof studyStatusSchema>;
export type GrammarCatalogQuery = z.infer<typeof grammarCatalogQuerySchema>;
export type CatalogTopicProgress = Pick<TopicProgressDto, 'theoryCompletedAt' | 'passedAt' | 'due'>;

export interface GrammarCatalogItem {
  topic: GrammarSummary;
  progress: CatalogTopicProgress | null;
  favorite: boolean | null;
}

export interface GrammarCatalogResponse {
  items: GrammarCatalogItem[];
  total: number;
  hasMore: boolean;
  nextCursor: string | null;
  availability: { progress: boolean; favorites: boolean };
}

export interface ProgressDto {
  counts: { learned: number; inProgress: number; due: number };
  topics: Partial<Record<string, TopicProgressDto>>;
  dueTopics: { topic: GrammarSummary; generation: number; reviewRevision: number; dueAt: string }[];
  nextReview: { topic: GrammarSummary; dueAt: string } | null;
}

export type ClozePromptSegment = Extract<ClozeSegment, { kind: 'text' }> | { kind: 'blank' };

export type ExercisePrompt =
  | Pick<Extract<Exercise, { type: 'choice' }>, 'type' | 'prompt' | 'options'>
  | { type: 'cloze'; segments: ClozePromptSegment[]; translation: string }
  | Pick<Extract<Exercise, { type: 'reorder' }>, 'type' | 'translation' | 'words'>
  | Pick<Extract<Exercise, { type: 'translate' }>, 'type' | 'prompt'>;

export interface AttemptTurnDto {
  attemptId: string;
  step: number;
  total: number;
  solved: number;
  exercise: ExercisePrompt;
}

export interface AttemptFeedback {
  correct: boolean;
  correctAnswer: string;
  correctOptionIndex?: number;
}

export interface AttemptAnswerDto {
  feedback: AttemptFeedback;
  next: AttemptTurnDto | null;
  result: LessonResult | null;
  dueAt: string | null;
}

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
