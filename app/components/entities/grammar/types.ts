import type { GrammarSummary, GrammarTheory, TopicProgressDto } from '#shared/types';

export interface GrammarTheoryProps {
  point: GrammarTheory;
}

export interface GrammarCardProps {
  topic: GrammarSummary;
  progress?: Pick<TopicProgressDto, 'theoryCompletedAt' | 'passedAt' | 'due'> | null;
  informational?: boolean;
}
