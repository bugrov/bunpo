import type { H3Event } from 'h3';
import { GRAMMAR_SESSION_HEADER } from '#shared/utils/grammarSession';

export const assertGrammarSession = (event: H3Event, userId: string) => {
  const expected = getRequestHeader(event, GRAMMAR_SESSION_HEADER);
  if (expected !== undefined && expected !== userId) {
    throw createError({ statusCode: 401 });
  }
};

// Ошибки учебного API не должны раскрывать данные или стек даже в dev.
export const defineGrammarHandler = <T>(
  handler: (event: Parameters<typeof setResponseHeader>[0]) => Promise<T>,
  resource: 'lesson' | 'favorite' | 'catalog' = 'lesson',
) => {
  return defineEventHandler(async (event) => {
    setResponseHeader(event, 'Cache-Control', 'private, no-store');

    try {
      return await handler(event);
    } catch (error) {
      const statusCode = createError(error instanceof Error ? error : { cause: error }).statusCode;
      switch (statusCode) {
        case 400:
          setResponseStatus(event, 400, 'Bad Request');

          return { statusCode, message: resource === 'lesson' ? 'Некорректный адрес урока' : 'Некорректный запрос' };
        case 401:
          setResponseStatus(event, 401, 'Unauthorized');

          return { statusCode, message: 'Требуется вход' };
        case 404:
          setResponseStatus(event, 404, 'Not Found');

          return { statusCode, message: 'Пункт грамматики не найден' };
        case 409:
          setResponseStatus(event, 409, 'Conflict');

          return { statusCode, message: 'Каталог изменился. Загрузите темы с начала.' };
        case 413:
          setResponseStatus(event, 413, 'Payload Too Large');

          return { statusCode, message: 'Запрос слишком большой' };
        case 415:
          setResponseStatus(event, 415, 'Unsupported Media Type');

          return { statusCode, message: 'Ожидается application/json' };
        default:
          setResponseStatus(event, 500, 'Internal Server Error');
          if (resource === 'favorite') {
            const message = 'Не удалось обработать закладку';
            console.error(message);

            return { statusCode: 500, message };
          }
          console.error('Ошибка учебного API:', error);

          return { statusCode: 500, message: 'Не удалось загрузить учебные материалы' };
      }
    }
  });
};
