import { shuffle } from './random';
import type { Exercise, LessonGrade, LessonResult, LessonSession, QueuedExercise, Rng } from '../types';

// Сколько упражнений в мини-тесте и какая доля верных с первой попытки нужна, чтобы тема считалась пройденной.
export const LESSON_SIZE = 5;
export const PASS_THRESHOLD = 0.75;

// Выбор упражнений для урока: типы чередуются, чтобы не было пяти однотипных подряд.
export const pickExercises = (pool: readonly Exercise[], count: number, rng: Rng = Math.random): Exercise[] => {
  const byType = new Map<Exercise['type'], Exercise[]>();

  for (const exercise of shuffle(pool, rng)) {
    byType.set(exercise.type, [...(byType.get(exercise.type) ?? []), exercise]);
  }

  const queues = shuffle([...byType.values()], rng);
  const picked: Exercise[] = [];

  while (picked.length < count && queues.some((queue) => queue.length > 0)) {
    for (const queue of queues) {
      const next = queue.shift();

      if (next && picked.length < count) {
        picked.push(next);
      }
    }
  }

  return picked;
};

export const createSession = (exercises: readonly Exercise[]): LessonSession => {
  return {
    queue: exercises.map((exercise, index) => ({ index, exercise })),
    total: exercises.length,
    firstAttempt: {},
  };
};

export const currentExercise = (session: LessonSession): QueuedExercise | undefined => session.queue[0];

export const isFinished = (session: LessonSession): boolean => session.queue.length === 0;

// Фиксирует ответ на текущее упражнение. Результат первой попытки запоминается один раз;
// неверное упражнение уходит в конец очереди и будет задано снова.
export const answerCurrent = (session: LessonSession, correct: boolean): LessonSession => {
  const [head, ...rest] = session.queue;

  if (!head) {
    return session;
  }

  const firstAttempt = head.index in session.firstAttempt ? session.firstAttempt : { ...session.firstAttempt, [head.index]: correct };

  return { ...session, queue: correct ? rest : [...rest, head], firstAttempt };
};

const gradeFor = (mistakes: number): LessonGrade => {
  if (mistakes === 0) {
    return 'good';
  }

  return mistakes === 1 ? 'hard' : 'again';
};

export const getResult = (session: LessonSession): LessonResult => {
  const outcomes = Object.values(session.firstAttempt);
  const firstTryCorrect = outcomes.filter(Boolean).length;
  const mistakes = outcomes.length - firstTryCorrect;
  const accuracy = session.total === 0 ? 0 : firstTryCorrect / session.total;

  return {
    total: session.total,
    firstTryCorrect,
    mistakes,
    accuracy,
    passed: accuracy >= PASS_THRESHOLD,
    grade: gradeFor(mistakes),
  };
};
