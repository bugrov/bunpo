import type { StudyStatus } from '../types';

export const getStudyStatus = (progress?: { passedAt: string | Date | null; theoryCompletedAt: string | Date | null } | null): StudyStatus => {
  if (progress?.passedAt) {
    return 'learned';
  }

  return progress?.theoryCompletedAt ? 'started' : 'fresh';
};
