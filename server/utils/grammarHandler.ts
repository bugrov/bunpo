// Ошибки учебного API не должны раскрывать данные или стек даже в dev.
export const defineGrammarHandler = <T>(handler: (event: Parameters<typeof setResponseHeader>[0]) => Promise<T>) => {
  return defineEventHandler(async (event) => {
    setResponseHeader(event, 'Cache-Control', 'private, no-store');

    try {
      return await handler(event);
    } catch (error) {
      const statusCode = createError(error instanceof Error ? error : { cause: error }).statusCode;
      switch (statusCode) {
        case 400:
          setResponseStatus(event, 400, 'Bad Request');

          return { statusCode, message: 'Некорректный адрес урока' };
        case 401:
          setResponseStatus(event, 401, 'Unauthorized');

          return { statusCode, message: 'Требуется вход' };
        case 404:
          setResponseStatus(event, 404, 'Not Found');

          return { statusCode, message: 'Пункт грамматики не найден' };
        default:
          console.error('Ошибка учебного API:', error);
          setResponseStatus(event, 500, 'Internal Server Error');

          return { statusCode: 500, message: 'Не удалось загрузить учебные материалы' };
      }
    }
  });
};
