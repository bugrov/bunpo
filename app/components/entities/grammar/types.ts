import type { CatalogTopicProgress, GrammarSummary, GrammarTheory } from '#shared/types';

export interface GrammarTheoryProps {
  point: GrammarTheory;
}

export interface GrammarCardProps {
  topic: GrammarSummary;
  progress?: CatalogTopicProgress | null;
  informational?: boolean;
}

export interface GrammarFavoriteButtonProps {
  favorite: boolean | null;
  pending?: boolean;
  retry?: boolean;
}
