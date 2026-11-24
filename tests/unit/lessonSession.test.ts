import { describe, expect, it } from 'vitest';
import {
  answerCurrent,
  createSession,
  currentExercise,
  getResult,
  isFinished,
  pickExercises,
} from '../../shared/utils/lessonSession';
import { shuffle } from '../../shared/utils/random';
import type { Exercise, Rng } from '../../shared/types';

const make = (index: number, type: Exercise['type'] = 'translate'): Exercise => {
  switch (type) {
    case 'choice':
      return { type, prompt: `c${String(index)}`, options: ['a', 'b'], answerIndex: 0 };
    case 'cloze':
      return { type, text: `z${String(index)}{{a}}`, translation: 'x' };
    case 'reorder':
      return { type, words: [`r${String(index)}`, 'b'], translation: 'x' };
    case 'translate':
      return { type, prompt: `t${String(index)}`, answers: ['a'] };
  }
};

// Детерминированный генератор для тестов (mulberry32).
const seeded = (seed: number): Rng => {
  let state = seed;

  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);

    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;

    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const exercises = (count: number): Exercise[] => Array.from({ length: count }, (_, index) => make(index));

describe('сессия урока', () => {
  it('все ответы верны с первой попытки: урок закончен, результат 100%', () => {
    let session = createSession(exercises(5));

    for (let step = 0; step < 5; step += 1) {
      expect(isFinished(session)).toBe(false);
      session = answerCurrent(session, true);
    }

    expect(isFinished(session)).toBe(true);
    expect(getResult(session)).toEqual({
      total: 5,
      firstTryCorrect: 5,
      mistakes: 0,
      accuracy: 1,
      passed: true,
      grade: 'good',
    });
  });

  it('проходит каждое упражнение один раз и заканчивает тест после пяти ошибок', () => {
    let session = createSession(exercises(5));

    for (let step = 0; step < 5; step += 1) {
      expect(currentExercise(session)?.index).toBe(step);
      session = answerCurrent(session, false);
    }

    expect(isFinished(session)).toBe(true);
    expect(getResult(session)).toMatchObject({ total: 5, firstTryCorrect: 0, mistakes: 5, passed: false, grade: 'again' });
    expect(answerCurrent(session, true)).toBe(session);
  });

  it('answerCurrent не меняет исходную сессию', () => {
    const session = createSession(exercises(2));
    const copy = JSON.stringify(session);

    answerCurrent(session, false);

    expect(JSON.stringify(session)).toBe(copy);
  });

  it('пустой урок сразу закончен', () => {
    expect(isFinished(createSession([]))).toBe(true);
  });
});

describe('оценка урока', () => {
  const run = (total: number, mistakes: number) => {
    let session = createSession(exercises(total));

    for (let index = 0; index < total; index += 1) {
      session = answerCurrent(session, index >= mistakes);
    }
    expect(isFinished(session)).toBe(true);

    return getResult(session);
  };

  it.each([
    [5, 0, 'good', true],
    [5, 1, 'hard', false],
    [5, 2, 'again', false],
    [5, 5, 'again', false],
  ] as const)('урок из %i упражнений, ошибок %i: оценка %s, пройдена %s', (total, mistakes, grade, passed) => {
    const result = run(total, mistakes);

    expect(result.grade).toBe(grade);
    expect(result.passed).toBe(passed);
  });

  it('для освоения нужны все правильные ответы', () => {
    expect(run(4, 1).accuracy).toBe(0.75);
    expect(run(4, 1).passed).toBe(false);
    expect(run(4, 0).passed).toBe(true);
    expect(run(0, 0).passed).toBe(false);
  });
});

describe('выбор упражнений для урока', () => {
  const pool = [
    ...[0, 1, 2].map((index) => make(index, 'choice')),
    ...[3, 4, 5].map((index) => make(index, 'cloze')),
    ...[6, 7, 8].map((index) => make(index, 'reorder')),
    ...[9, 10, 11].map((index) => make(index, 'translate')),
  ];

  it('возвращает ровно столько упражнений, сколько просили, без повторов', () => {
    const picked = pickExercises(pool, 5, seeded(1));

    expect(picked).toHaveLength(5);
    expect(new Set(picked).size).toBe(5);
  });

  it('разные типы идут вперемешку: из 4 упражнений по одному каждого типа', () => {
    const picked = pickExercises(pool, 4, seeded(7));

    expect(new Set(picked.map((exercise) => exercise.type)).size).toBe(4);
  });

  it('если в пуле меньше упражнений, чем нужно, возвращает все', () => {
    expect(pickExercises(pool.slice(0, 3), 5, seeded(1))).toHaveLength(3);
  });

  it('пул из одного типа даёт упражнения этого типа', () => {
    const picked = pickExercises([0, 1, 2, 3, 4, 5].map((index) => make(index, 'choice')), 5, seeded(2));

    expect(picked.every((exercise) => exercise.type === 'choice')).toBe(true);
  });

  it('при одном и том же генераторе результат одинаковый', () => {
    expect(pickExercises(pool, 5, seeded(42))).toEqual(pickExercises(pool, 5, seeded(42)));
  });

  it('не меняет исходный пул', () => {
    const copy = [...pool];

    pickExercises(pool, 5, seeded(3));

    expect(pool).toEqual(copy);
  });
});

describe('shuffle', () => {
  it('возвращает перестановку тех же элементов и не меняет исходный массив', () => {
    const source = [1, 2, 3, 4, 5, 6];
    const result = shuffle(source, seeded(5));

    expect([...result].sort()).toEqual(source);
    expect(source).toEqual([1, 2, 3, 4, 5, 6]);
  });
});
