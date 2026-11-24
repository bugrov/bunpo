import type { LessonGrade } from '#shared/types';

export const lessonGradeLabels = { good: 'Хорошо', hard: 'Сложно', again: 'Повторить' } satisfies Record<LessonGrade, string>;
