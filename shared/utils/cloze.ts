import type { ClozeSegment } from '../types';

// {{ответ|вариант}}: пропуск в упражнении, после первого значения идут допустимые альтернативы.
// Источник общий для схемы контента и для разбора в уроке.
export const BLANK_SOURCE = String.raw`\{\{([^{}|]+(?:\|[^{}|]+)*)\}\}`;

const BLANK = new RegExp(BLANK_SOURCE, 'g');

export const parseCloze = (text: string): ClozeSegment[] => {
  const segments: ClozeSegment[] = [];
  let cursor = 0;

  for (const match of text.matchAll(BLANK)) {
    if (match.index > cursor) {
      segments.push({ kind: 'text', text: text.slice(cursor, match.index) });
    }

    segments.push({ kind: 'blank', answers: (match[1] ?? '').split('|') });
    cursor = match.index + match[0].length;
  }

  if (cursor < text.length) {
    segments.push({ kind: 'text', text: text.slice(cursor) });
  }

  return segments;
};
