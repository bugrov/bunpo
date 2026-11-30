import type { AttemptTurnDto, ExercisePrompt, GrammarTheory, LessonResult } from '#shared/types';

export type ChoiceExercise = Extract<ExercisePrompt, { type: 'choice' }>;
export type ClozeExercise = Extract<ExercisePrompt, { type: 'cloze' }>;
export type ReorderExercise = Extract<ExercisePrompt, { type: 'reorder' }>;
export type TranslateExercise = Extract<ExercisePrompt, { type: 'translate' }>;

export type LessonStage = 'theory' | 'practice' | 'result';

export interface ExerciseTextProps {
  text: string;
  kind?: 'choice' | 'translate' | 'translation';
}

export interface ExerciseChoiceProps {
  exercise: ChoiceExercise;
  locked: boolean;
  correctOptionIndex?: number;
}

export interface ExerciseClozeProps {
  exercise: ClozeExercise;
  locked: boolean;
}

export interface ExerciseReorderProps {
  exercise: ReorderExercise;
  locked: boolean;
}

export interface ExerciseTranslateProps {
  exercise: TranslateExercise;
  locked: boolean;
}

export interface LessonFlowProps {
  point: GrammarTheory;
}

export interface LessonFavoriteProps {
  grammarId: string;
  userId: string;
}

export interface LessonFavoriteEmits {
  'session-expired': [];
}

export interface LessonFlowEmits {
  theoryCompleted: [];
}

export interface LessonPracticeProps {
  initialTurn: AttemptTurnDto;
  submissionPaused?: boolean;
}

export interface LessonPracticeEmits {
  finished: [result: LessonResult];
  recover: [];
}

export interface LessonFeedbackProps {
  correct: boolean;
  answer: string;
}

export interface LessonSummaryProps {
  result: LessonResult;
  manual: boolean;
  canRepeat: boolean;
  retryDisabled: boolean;
  retryPending: boolean;
}

export interface LessonResetProps {
  confirming: boolean;
  disabled: boolean;
  pending: boolean;
  error: string;
}
