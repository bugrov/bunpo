import type { GrammarSummary, LessonResult, ProgressDto } from '#shared/types';

export type ReviewAppointment = ProgressDto['dueTopics'][number];

export interface CompletedReview {
  position: number;
  topic: GrammarSummary;
  result: LessonResult;
}

export interface ReviewRuleProps {
  attemptId: string;
  locked: boolean;
}
