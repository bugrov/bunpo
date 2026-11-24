import type { H3Event } from 'h3';
import type { ProgressErrorCode } from '../../shared/types';
import { ProgressError } from './progress';

export { PROGRESS_BODY_BYTES } from '../../shared/schemas/progress';

const progressErrors = {
  'not-found': [404, 'Попытка не найдена'],
  'invalid-answer': [400, 'Некорректный ответ на упражнение'],
  'state-changed': [409, 'Прогресс изменился. Обновите данные'],
  'step-changed': [409, 'Шаг попытки изменился'],
  'content-changed': [409, 'Упражнения изменились. Начните попытку заново'],
} as const satisfies Record<ProgressErrorCode, readonly [number, string]>;

const httpErrors = new Map<number | undefined, string>([
  [400, 'Некорректный запрос'],
  [401, 'Требуется вход'],
  [404, 'Пункт грамматики не найден'],
  [413, 'Запрос слишком большой'],
  [415, 'Ожидается application/json'],
]);

export const defineProgressHandler = <T>(handler: (event: H3Event) => Promise<T>) => defineEventHandler(async (event) => {
  setResponseHeader(event, 'Cache-Control', 'private, no-store');

  try {
    return await handler(event);
  } catch (error) {
    if (error instanceof ProgressError) {
      const [statusCode, message] = progressErrors[error.code];
      setResponseStatus(event, statusCode);

      return { statusCode, message, code: error.code };
    }

    const code = createError(error instanceof Error ? error : { cause: error }).statusCode;
    const message = httpErrors.get(code);
    if (message) {
      setResponseStatus(event, code);

      return { statusCode: code, message };
    }

    console.error('Ошибка API прогресса');
    setResponseStatus(event, 500);

    return { statusCode: 500, message: 'Не удалось обработать прогресс' };
  }
});
