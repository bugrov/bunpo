import type { H3Event } from 'h3';
import type { z } from 'zod';

const h3RawBody = Symbol.for('h3RawBody');
const hasAdapterBody = (event: H3Event) => {
  const request = event.node.req;

  return h3RawBody in request || Boolean(event.web?.request?.body)
    || event._requestBody !== undefined || 'rawBody' in request || 'body' in request;
};

const readLimitedBody = async (event: H3Event, maxBytes: number): Promise<Buffer> => {
  if (Number(getRequestHeader(event, 'content-length')) > maxBytes) {
    throw createError({ statusCode: 413 });
  }

  const request = event.node.req;
  const cached: unknown = Reflect.get(request, h3RawBody);
  if (Buffer.isBuffer(cached)) {
    if (cached.byteLength > maxBytes) {
      throw createError({ statusCode: 413 });
    }

    return cached;
  }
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
  const adapted: ReadableStream<unknown> | undefined = hasAdapterBody(event) ? getRequestWebStream(event) : undefined;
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

  return Buffer.concat(chunks, size);
};

export const bufferLimitedRequestBody = async (event: H3Event, maxBytes: number) => {
  const framing = getRequestHeader(event, 'content-length') ?? getRequestHeader(event, 'transfer-encoding');
  const hasBody = hasAdapterBody(event) || Boolean(framing);
  const body = hasBody ? await readLimitedBody(event, maxBytes) : Buffer.alloc(0);
  // Адаптер Nuxt использует кэш h3 при создании Request для чтения cookie.
  Object.defineProperty(event.node.req, h3RawBody, { value: body, configurable: true, writable: true });
};

const readLimitedJson = async (event: H3Event, maxBytes: number): Promise<unknown> => {
  const body = await readLimitedBody(event, maxBytes);
  try {
    return JSON.parse(body.toString('utf8')) as unknown;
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
