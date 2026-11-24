import type { H3Event } from 'h3';
import type { z } from 'zod';

const h3RawBody = Symbol.for('h3RawBody');

const readLimitedJson = async (event: H3Event, maxBytes: number): Promise<unknown> => {
  if (Number(getRequestHeader(event, 'content-length')) > maxBytes) {
    throw createError({ statusCode: 413 });
  }

  const request = event.node.req;
  const chunks: Uint8Array[] = [];
  let size = 0;
  const append = (value: unknown) => {
    const chunk = typeof value === 'string' ? Buffer.from(value) : value;
    if (!(chunk instanceof Uint8Array)) {
      throw createError({ statusCode: 400 });
    }
    size += chunk.byteLength;
    if (size > maxBytes) {
      throw createError({ statusCode: 413 });
    }
    chunks.push(chunk);
  };

  // Nuxt может буферизовать тело при чтении сессии. H3 вернёт его из кэша.
  const hasAdapterBody = h3RawBody in request || Boolean(event.web?.request?.body)
    || event._requestBody !== undefined || 'rawBody' in request || 'body' in request;
  const adapted: ReadableStream<unknown> | undefined = hasAdapterBody ? getRequestWebStream(event) : undefined;
  if (adapted) {
    const reader = adapted.getReader();
    try {
      let chunk = await reader.read();
      while (!chunk.done) {
        append(chunk.value);
        chunk = await reader.read();
      }
    } finally {
      reader.releaseLock();
    }
  } else {
    // Не закрываем сокет при превышении лимита, чтобы Nitro смог вернуть 413.
    const stream: AsyncIterable<unknown> = request.iterator({ destroyOnReturn: false });
    for await (const chunk of stream) {
      append(chunk);
    }
  }

  try {
    return JSON.parse(Buffer.concat(chunks, size).toString('utf8')) as unknown;
  } catch {
    throw createError({ statusCode: 400 });
  }
};

// Тело мутирующих запросов читаем только как JSON. Кросс-сайтовая HTML-форма не может отправить такой content-type
// (а fetch с ним требует CORS preflight, которого у нас нет), поэтому это защита от CSRF, в том числе от CSRF на вход.
export const readValidatedJsonBody = async <T extends z.ZodType>(event: H3Event, schema: T, maxBytes?: number): Promise<z.output<T>> => {
  const contentType = getRequestHeader(event, 'content-type')?.split(';', 1)[0]?.trim().toLowerCase();

  if (contentType !== 'application/json') {
    throw createError({ statusCode: 415, statusMessage: 'Unsupported Media Type', message: 'Ожидается application/json' });
  }

  const validate = zodValidator(schema);
  if (maxBytes === undefined) {
    return readValidatedBody(event, validate);
  }

  const result = validate(await readLimitedJson(event, maxBytes));
  if (result === false) {
    throw createError({ statusCode: 400 });
  }

  return result;
};
