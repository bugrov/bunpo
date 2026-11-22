import { describe, expect, it } from 'vitest';
import { checkExercise, describeCorrectAnswer, normalizeAnswer } from '../../shared/utils/answer';
import type { Exercise } from '../../shared/types';

const choice: Exercise = { type: 'choice', prompt: 'わたし＿学生です。', options: ['は', 'を', 'に'], answerIndex: 0 };
const cloze: Exercise = { type: 'cloze', text: 'わたしは{{がくせい|学生}}{{です}}。', translation: 'Я студент.' };
const reorder: Exercise = { type: 'reorder', words: ['わたしは', '学生', 'です'], translation: 'Я студент.' };
const translate: Exercise = { type: 'translate', prompt: 'Это ручка.', answers: ['これはペンです。', 'これはぺんです。'] };

describe('normalizeAnswer', () => {
  it('убирает пробелы и знаки препинания (японские и латинские)', () => {
    expect(normalizeAnswer(' これ は、ペン です。 ')).toBe('これはペンです');
    expect(normalizeAnswer('本当？！')).toBe('本当');
  });

  it('приводит полноширинные символы и регистр латиницы к единому виду', () => {
    expect(normalizeAnswer('ＡＢＣ １２３')).toBe('abc123');
  });

  it('сохраняет долготу ー и не смешивает хирагану с катаканой', () => {
    expect(normalizeAnswer('コーヒー')).toBe('コーヒー');
    expect(normalizeAnswer('こーひー')).not.toBe(normalizeAnswer('コーヒー'));
  });
});

describe('checkExercise: choice', () => {
  it('верный индекс принимается, неверный нет', () => {
    expect(checkExercise(choice, { type: 'choice', index: 0 })).toBe(true);
    expect(checkExercise(choice, { type: 'choice', index: 1 })).toBe(false);
  });

  it('ответ другого типа отклоняется', () => {
    expect(checkExercise(choice, { type: 'translate', text: 'は' })).toBe(false);
  });
});

describe('checkExercise: cloze', () => {
  it('принимает основной ответ и допустимые варианты в каждом пропуске', () => {
    expect(checkExercise(cloze, { type: 'cloze', inputs: ['学生', 'です'] })).toBe(true);
    expect(checkExercise(cloze, { type: 'cloze', inputs: ['がくせい', 'です'] })).toBe(true);
  });

  it('игнорирует пробелы вокруг ответа', () => {
    expect(checkExercise(cloze, { type: 'cloze', inputs: [' 学生 ', 'です '] })).toBe(true);
  });

  it('отклоняет неверный, пропущенный и переставленный ответ', () => {
    expect(checkExercise(cloze, { type: 'cloze', inputs: ['学生', 'でした'] })).toBe(false);
    expect(checkExercise(cloze, { type: 'cloze', inputs: ['学生'] })).toBe(false);
    expect(checkExercise(cloze, { type: 'cloze', inputs: ['です', '学生'] })).toBe(false);
  });
});

describe('checkExercise: reorder', () => {
  it('принимает только правильный порядок слов', () => {
    expect(checkExercise(reorder, { type: 'reorder', words: ['わたしは', '学生', 'です'] })).toBe(true);
    expect(checkExercise(reorder, { type: 'reorder', words: ['学生', 'わたしは', 'です'] })).toBe(false);
    expect(checkExercise(reorder, { type: 'reorder', words: ['わたしは', '学生'] })).toBe(false);
  });
});

describe('checkExercise: translate', () => {
  it('принимает любой из допустимых ответов, игнорируя знаки и пробелы', () => {
    expect(checkExercise(translate, { type: 'translate', text: 'これはペンです。' })).toBe(true);
    expect(checkExercise(translate, { type: 'translate', text: 'これは ぺん です' })).toBe(true);
  });

  it('отклоняет другой ответ и пустую строку', () => {
    expect(checkExercise(translate, { type: 'translate', text: 'これはほんです' })).toBe(false);
    expect(checkExercise(translate, { type: 'translate', text: '' })).toBe(false);
  });
});

describe('describeCorrectAnswer', () => {
  it('показывает правильный ответ для каждого типа', () => {
    expect(describeCorrectAnswer(choice)).toBe('は');
    expect(describeCorrectAnswer(cloze)).toBe('わたしはがくせいです。');
    expect(describeCorrectAnswer(reorder)).toBe('わたしは学生です');
    expect(describeCorrectAnswer(translate)).toBe('これはペンです。');
  });

  it('убирает разметку фуриганы из показываемого ответа', () => {
    const withFurigana: Exercise = { type: 'cloze', text: '{私|わたし}は{{学生|がくせい}}です。', translation: 'x' };

    expect(describeCorrectAnswer(withFurigana)).toBe('私は学生です。');
  });
});
