import { isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const maxInputBytes = 1024 * 1024;
const pre = 'PreToolUse';
const post = 'PostToolUse';

const session = /\b(?:requireUserSession|getUserSession|setUserSession|replaceUserSession|clearUserSession|useUserSession)\s*\(/;
const cookies = /\b(?:getCookie|setCookie|deleteCookie|parseCookies|useCookie)\s*\(|\b(?:cookie|authorization)\s*:/i;
const cache = /\b(?:defineCachedEventHandler|cachedEventHandler|defineCachedFunction|cachedFunction)\s*\(|\b(?:routeRules|swr|isr|cache)\s*:/;
const environment = /\buseRuntimeConfig\s*\(|\bruntimeConfig\s*:|\bprocess\.env\b/;
const codeFile = /\.(?:[cm]?[jt]s|vue)$/i;
const envFile = /(?:^|\/)\.env(?:\.|$)/i;

const guidance = {
  api: 'Примени bunpo-api-security. Проверь серверную валидацию, сессию и доступ к ресурсу.',
  db: 'Проверь параметризацию Drizzle и ограничение выборки правами владельца.',
  session: 'Проверь серверную авторизацию, сессию, cookies и токены.',
  cache: 'Проверь ключ кэша и исключи персональные ответы из общего кэша.',
  config: 'Проверь настройки окружения, приватный runtimeConfig и заголовки безопасности.',
  sql: 'Добавлен sql.raw. Проверь, что ввод пользователя параметризован через Drizzle.',
  html: 'Добавлен v-html. Проверь происхождение HTML и его очистку.',
  dom: 'Добавлена запись в innerHTML. Проверь происхождение HTML и его очистку.',
  privateCache: 'Обнаружены общий кэш и признаки персональной сессии. Проверь доступ владельца, гостя и другого пользователя.',
};

const projectPath = (cwd, target) => {
  const path = relative(root, resolve(cwd, target.replaceAll('\\', '/')));
  if (!path || isAbsolute(path) || path === '..' || path.startsWith('..' + sep)) {
    return '';
  }

  return path.split(sep).join('/');
};

const pathWarnings = (path, warnings) => {
  const lower = path.toLowerCase();
  if (lower.startsWith('server/api/')) {
    warnings.add(guidance.api);
  }
  if (lower.startsWith('server/db/') || lower === 'server/utils/db.ts') {
    warnings.add(guidance.db);
  }

  const words = path.replace(/([a-z\d])([A-Z])/g, '$1-$2').toLowerCase().split(/[/_.-]+/);
  if ((lower.startsWith('server/') || lower.startsWith('app/middleware/'))
    && words.some((word) => /^(?:auth|oauth|authorization|login|logout|register|session|sessions|cookie|cookies|token|tokens|jwt|csrf|security|guard|guest)$/.test(word))) {
    warnings.add(guidance.session);
  }
  if (lower.startsWith('server/') && words.includes('cache')) {
    warnings.add(guidance.cache);
  }
  const securityMiddleware = lower.startsWith('server/middleware/')
    && /\b(?:headers|cors|csp|rate-?limit)\b/.test(words.join('-'));
  if (lower === 'nuxt.config.ts' || lower === 'vercel.json' || envFile.test(path) || securityMiddleware) {
    warnings.add(guidance.config);
  }
};

const patchFiles = (command) => {
  const lines = command.trimEnd().split(/\r?\n/);
  if (lines[0] !== '*** Begin Patch' || lines.at(-1) !== '*** End Patch') {
    return [];
  }

  const files = [];
  for (const line of lines.slice(1, -1)) {
    const header = /^\*\*\* (Add|Update|Delete) File: (.+)$/.exec(line);
    if (header) {
      files.push({ source: header[2], target: header[2], changed: [], added: [], context: [] });
      continue;
    }

    const file = files.at(-1);
    if (!file) {
      continue;
    }

    const move = /^\*\*\* Move to: (.+)$/.exec(line);
    if (move) {
      file.target = move[1];
    } else if (line.startsWith('+')) {
      file.changed.push(line.slice(1));
      file.added.push(line.slice(1));
    } else if (line.startsWith('-')) {
      file.changed.push(line.slice(1));
    } else if (line.startsWith(' ')) {
      file.context.push(line.slice(1));
    }
  }

  return files;
};

const isCode = (line) => !/^\s*(?:\/\/|\/\*|\*|<!--)/.test(line);

const patchWarnings = (command, cwd, hookEvent) => {
  const warnings = new Set();
  for (const file of patchFiles(command)) {
    const source = projectPath(cwd, file.source);
    const target = projectPath(cwd, file.target);
    if (hookEvent === pre) {
      pathWarnings(source, warnings);
      pathWarnings(target, warnings);
    }
    if (!target || envFile.test(source) || envFile.test(target) || !codeFile.test(target)) {
      continue;
    }

    if (hookEvent === pre) {
      const changed = file.changed.filter(isCode).join('\n');
      if (session.test(changed) || cookies.test(changed)) {
        warnings.add(guidance.session);
      }
      if (cache.test(changed)) {
        warnings.add(guidance.cache);
      }
      if (environment.test(changed)) {
        warnings.add(guidance.config);
      }
      continue;
    }

    const added = file.added.filter(isCode).join('\n');
    if (/\bsql\.raw\s*\(/.test(added)) {
      warnings.add(guidance.sql);
    }
    if (/\bv-html\s*=/.test(added)) {
      warnings.add(guidance.html);
    }
    if (/\binnerHTML\s*(?:\+=|=(?!=|>))/.test(added)) {
      warnings.add(guidance.dom);
    }
    if (target.startsWith('server/') && cache.test(added)
      && session.test([...file.added, ...file.context].filter(isCode).join('\n'))) {
      warnings.add(guidance.privateCache);
    }
  }

  return warnings;
};

// Только прямые вызовы с параметром пути первым. Строки с интерполяцией,
// перенаправления и другие составные выражения остаются вне этой проверки.
const singleQuoted = "'(?:[^'\\r\\n]|'')*'";
const doubleQuoted = '"[^"\r\n$\x60]*"';
const bareWord = '[\\w./\\\\:\\[\\]-]+';
const literal = [singleQuoted, doubleQuoted, bareWord].join('|');
const shellWrite = new RegExp(
  '^[\\t ]*(?:(Set-Content|Add-Content)[\\t ]+-(LiteralPath|Path)|(Out-File)[\\t ]+-FilePath)'
  + '[\\t ]+(' + literal + ')'
  + '(?:[\\t ]+-(?:Value|InputObject|Encoding|ErrorAction)[\\t ]+(?:' + literal + ')'
  + '|[\\t ]+-(?:NoNewline|Force|Append|NoClobber))*[\\t ]*$',
  'i',
);

const shellWarnings = (command, cwd) => {
  const warnings = new Set();
  const match = shellWrite.exec(command.trim());
  if (!match) {
    return warnings;
  }

  const token = match[4];
  const target = token.startsWith("'") || token.startsWith('"') ? token.slice(1, -1).replaceAll("''", "'") : token;
  const literalPath = match[2]?.toLowerCase() === 'literalpath';
  if (literalPath || !/[*?[\]]/.test(target)) {
    pathWarnings(projectPath(cwd, target), warnings);
  }

  return warnings;
};

const readEvent = async () => {
  const chunks = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    size += chunk.length;
    if (size <= maxInputBytes) {
      chunks.push(chunk);
    }
  }
  if (size > maxInputBytes) {
    return null;
  }

  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
};

const main = async () => {
  const event = await readEvent();
  const cwd = event?.cwd;
  const command = event?.tool_input?.command;
  const hookEvent = event?.hook_event_name;
  const tool = event?.tool_name;
  if (typeof cwd !== 'string' || !isAbsolute(cwd) || typeof command !== 'string') {
    return;
  }

  let warnings;
  if (hookEvent === pre && tool === 'Bash') {
    warnings = shellWarnings(command, cwd);
  } else if (tool === 'apply_patch' && (hookEvent === pre
    || (hookEvent === post && typeof event.tool_response === 'string' && /^Exit code: 0(?:\r?\n|$)/.test(event.tool_response)))) {
    warnings = patchWarnings(command, cwd, hookEvent);
  }

  if (warnings?.size) {
    process.stdout.write(JSON.stringify({
      hookSpecificOutput: {
        hookEventName: hookEvent,
        additionalContext: 'Security Guidance Bunpo. ' + [...warnings].join(' '),
      },
    }) + '\n');
  }
};

try {
  await main();
} catch {
  // Повреждённый ввод не должен прерывать работу или попадать в вывод.
}
