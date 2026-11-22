import type { Rng } from '../types';

// Случайная перестановка (не меняет исходный массив). Генератор подменяется в тестах.
export const shuffle = <T>(items: readonly T[], rng: Rng = Math.random): T[] => {
  const pending = [...items];
  const result: T[] = [];

  while (pending.length > 0) {
    result.push(...pending.splice(Math.floor(rng() * pending.length), 1));
  }

  return result;
};
