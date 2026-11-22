import type { Exercise, GrammarPoint, LessonResult } from '#shared/types';

export type ChoiceExercise = Extract<Exercise, { type: 'choice' }>;
export type ClozeExercise = Extract<Exercise, { type: 'cloze' }>;
export type ReorderExercise = Extract<Exercise, { type: 'reorder' }>;
export type TranslateExercise = Extract<Exercise, { type: 'translate' }>;

export type LessonStage = 'theory' | 'practice' | 'result';

// revealed: ответ уже проверен, правка заблокирована и показан результат.
export interface ExerciseChoiceProps {
  exercise: ChoiceExercise;
  revealed: boolean;
}

export interface ExerciseClozeProps {
  exercise: ClozeExercise;
  revealed: boolean;
}

export interface ExerciseReorderProps {
  exercise: ReorderExercise;
  revealed: boolean;
}

export interface ExerciseTranslateProps {
  exercise: TranslateExercise;
  revealed: boolean;
}

export interface LessonFlowProps {
  point: GrammarPoint;
}

export interface LessonFlowEmits {
  theoryCompleted: [];
}

export interface LessonPracticeProps {
  exercises: Exercise[];
}

export interface LessonFeedbackProps {
  correct: boolean;
  answer: string;
}

export interface LessonSummaryProps {
  result: LessonResult;
}
