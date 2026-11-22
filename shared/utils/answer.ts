import { parseCloze } from './cloze';
import { stripFurigana } from './furigana';
import type { Exercise, ExerciseAnswer } from '../types';

// Пробелы и знаки препинания (японские и латинские) в ответе не важны.
const IGNORED = /[\s\p{P}]/gu;

// Полноширинные символы приводятся к обычным, регистр латиницы не важен. Хирагану и катакану не смешиваем.
export const normalizeAnswer = (text: string): string => {
  return text.normalize('NFKC').replace(IGNORED, '').toLowerCase();
};

const answersMatch = (input: string, accepted: readonly string[]): boolean => {
  const normalized = normalizeAnswer(input);

  return normalized !== '' && accepted.some((answer) => normalizeAnswer(answer) === normalized);
};

export const checkExercise = (exercise: Exercise, answer: ExerciseAnswer): boolean => {
  switch (exercise.type) {
    case 'choice': {
      return answer.type === 'choice' && answer.index === exercise.answerIndex;
    }
    case 'cloze': {
      if (answer.type !== 'cloze') {
        return false;
      }

      const blanks = parseCloze(exercise.text).flatMap((segment) => (segment.kind === 'blank' ? [segment.answers] : []));

      return blanks.length === answer.inputs.length && blanks.every((accepted, index) => answersMatch(answer.inputs[index] ?? '', accepted));
    }
    case 'reorder': {
      return (
        answer.type === 'reorder' &&
        answer.words.length === exercise.words.length &&
        answer.words.every((word, index) => word === exercise.words[index])
      );
    }
    case 'translate': {
      return answer.type === 'translate' && answersMatch(answer.text, exercise.answers);
    }
  }
};

// Правильный ответ для показа после проверки (без разметки фуриганы).
export const describeCorrectAnswer = (exercise: Exercise): string => {
  switch (exercise.type) {
    case 'choice': {
      return stripFurigana(exercise.options[exercise.answerIndex] ?? '');
    }
    case 'cloze': {
      const filled = parseCloze(exercise.text).map((segment) => (segment.kind === 'text' ? segment.text : (segment.answers[0] ?? '')));

      return stripFurigana(filled.join(''));
    }
    case 'reorder': {
      return exercise.words.join('');
    }
    case 'translate': {
      return exercise.answers[0] ?? '';
    }
  }
};
