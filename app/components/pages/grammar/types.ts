import type { GrammarSummary, StudyStatus } from '#shared/types';

export interface GrammarCatalogFilters {
  level: GrammarSummary['level'] | '';
  studyStatus: StudyStatus | '';
  favoritesOnly: boolean;
}

export interface GrammarFavoriteWrite {
  favorite: boolean;
  pending: boolean;
}
