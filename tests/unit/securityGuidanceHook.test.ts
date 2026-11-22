import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const cwd = fileURLToPath(new URL('../../', import.meta.url));
const script = resolve(cwd, '.codex/hooks/security-guidance.mjs');
const pre = 'PreToolUse';
const post = 'PostToolUse';
const secret = 'synthetic-secret-value-do-not-echo';

const run = (input: string) => {
  const result = spawnSync(process.execPath, [script], {
    cwd,
    input,
    encoding: 'utf8',
    timeout: 5_000,
  });
  expect(result.error).toBeUndefined();
  expect(result.status).toBe(0);
  expect(result.stderr).toBe('');
  expect(result.stdout).not.toContain(secret);

  return result.stdout;
};

const event = (
  command: string,
  hookEvent = pre,
  toolName = 'apply_patch',
  toolResponse = 'Exit code: 0\nOutput:\nSuccess.',
  toolCwd = cwd,
) => JSON.stringify({
  cwd: toolCwd,
  hook_event_name: hookEvent,
  tool_name: toolName,
  tool_input: { command },
  tool_response: toolResponse,
});

const patch = (...lines: string[]) => [
  '*** Begin Patch',
  ...lines,
  '*** End Patch',
].join('\n');

const add = (path: string, line: string) => patch(`*** Add File: ${path}`, `+${line}`);

const warning = (input: string, hookEvent: string, fragment: string) => {
  const output = run(input);
  const actual: unknown = JSON.parse(output);
  const context: unknown = expect.stringContaining(fragment);
  expect(actual).toEqual({
    hookSpecificOutput: {
      hookEventName: hookEvent,
      additionalContext: context,
    },
  });

  return output;
};

describe('Security Guidance', () => {
  it('регистрирует только согласованные события и инструменты', () => {
    const config: unknown = JSON.parse(readFileSync(resolve(cwd, '.codex/hooks.json'), 'utf8'));
    const handler = { type: 'command', command: 'node ".codex/hooks/security-guidance.mjs"', timeout: 5 };
    expect(config).toEqual({
      hooks: {
        PreToolUse: [{ matcher: '^(apply_patch|Bash)$', hooks: [handler] }],
        PostToolUse: [{ matcher: '^apply_patch$', hooks: [handler] }],
      },
    });
  });

  it.each([
    ['server/api/auth/login.post.ts', 'сесси'],
    ['server/api/account/[id].get.ts', 'bunpo-api-security'],
    ['server/db/schema.ts', 'Drizzle'],
    ['server/utils/db.ts', 'Drizzle'],
    ['server/utils/sessionCookie.ts', 'cookies'],
    ['app/middleware/auth.global.ts', 'сервер'],
    ['server/utils/review-cache.ts', 'кэш'],
    ['server/middleware/securityHeaders.ts', 'заголовки безопасности'],
    ['nuxt.config.ts', 'runtimeConfig'],
    ['vercel.json', 'окружени'],
  ])('предупреждает о чувствительном файле %s', (path, fragment) => {
    warning(event(add(path, 'export default {}')), pre, fragment);
  });

  it('учитывает маркеры кэша и удаление проверки даже вне типового пути', () => {
    warning(event(add('server/utils/grammar.ts', 'defineCachedEventHandler(handler)')), pre, 'кэш');
    warning(event(patch('*** Update File: server/utils/handler.ts', '@@', '-requireUserSession(event)')), pre, 'сесси');
  });

  it('учитывает удаление и перенос в чувствительную папку', () => {
    warning(event(patch('*** Delete File: server/api/current.get.ts')), pre, 'bunpo-api-security');
    warning(event(patch('*** Update File: server/utils/item.ts', '*** Move to: server/db/item.ts', '@@', '+item')), pre, 'Drizzle');
  });

  it('разрешает абсолютные пути с обратной косой чертой и относительные пути из подпапки', () => {
    const absolute = resolve(cwd, 'server/api/auth/login.post.ts');
    if (process.platform === 'win32') {
      warning(event(add(absolute, 'code')), pre, 'сесси');
    }

    warning(event(add('auth/login.post.ts', 'code'), pre, 'apply_patch', 'ignored', resolve(cwd, 'server/api')), pre, 'сесси');
  });

  it.each([
    ["Set-Content -LiteralPath 'server/api/account/[id].get.ts' -Value 'fixture'"],
    ['Add-Content -Path "server\\api\\account.get.ts" -Value fixture'],
    ["Out-File -FilePath 'server/api/account.get.ts' -InputObject 'fixture'"],
    ["Set-Content -LiteralPath 'server/api/account.get.ts' -Value 'fixture; text' -ErrorAction Stop"],
  ])('предупреждает для прямой PowerShell-записи %s', (command) => {
    warning(event(command, pre, 'Bash'), pre, 'bunpo-api-security');
  });

  it.each([
    "Get-Content -LiteralPath 'server/api/account.get.ts'",
    "Write-Output 'Set-Content -Path server/api/account.get.ts'",
    "Set-Content -Path $target -Value 'fixture'",
    'Set-Content -Path "server/api/$target" -Value fixture',
    'Set-Content -Path server/api/*.ts -Value fixture',
    "Set-Content -Path 'notes.txt' -Value fixture; Set-Content -Path 'server/api/account.get.ts' -Value fixture",
    "'fixture' > server/api/account.get.ts",
    'node update-fixtures.mjs',
    "Set-Content -LiteralPath 'app/assets/css/main.css' -Value 'body {}'",
  ])('оставляет операцию без предупреждения %s', (command) => {
    expect(run(event(command, pre, 'Bash'))).toBe('');
  });

  it.each([
    add('app/assets/css/main.css', 'body {}'),
    add('app/components/ui/UiExample.vue', '<div>{{ label }}</div>'),
    add('app/components/ui/UiExample.vue', '<div>{{ label }}</div>\n+*** Add File: server/api/fake.get.ts'),
    add('../server/api/outside.get.ts', 'code'),
  ])('игнорирует нечувствительные и внешние цели', (command) => {
    expect(run(event(command))).toBe('');
    expect(run(event(command, post))).toBe('');
  });

  it.each([
    ['server/db/query.ts', 'sql.raw(value)', 'sql.raw'],
    ['app/components/ui/UiExample.vue', '<div v-html="value" />', 'v-html'],
    ['app/utils/dom.ts', 'element.innerHTML = html', 'innerHTML'],
  ])('сообщает о добавленном паттерне %s после успешного патча', (path, line, fragment) => {
    warning(event(add(path, line), post), post, fragment);
    expect(run(event(add(path, line), post, 'apply_patch', 'Exit code: 1\nOutput:\nFailed.'))).toBe('');
    expect(run(event(patch(`*** Update File: ${path}`, '@@', `-${line}`), post))).toBe('');
  });

  it('предупреждает об общем кэше при признаке персональной сессии в том же файле', () => {
    const cache = '+const handler = defineCachedEventHandler(load)';
    const session = ' const session = await requireUserSession(event)';
    warning(event(patch('*** Update File: server/api/profile.get.ts', '@@', session, cache), post), post, 'общий кэш');
    expect(run(event(patch(
      '*** Update File: server/api/profile.get.ts', '@@', session,
      '*** Update File: server/api/grammar.get.ts', '@@', cache,
    ), post))).toBe('');
  });

  it('не раскрывает вход и не проверяет содержимое файлов окружения', () => {
    const command = add('.env.local', `TOKEN=${secret}\n+sql.raw(token)`);
    warning(event(command), pre, 'окружени');
    expect(run(event(command, post))).toBe('');
    warning(event(add('server/api/profile.get.ts', `const value = '${secret}'`)), pre, 'bunpo-api-security');
  });

  it.each([
    '{ malformed',
    'null',
    '[]',
    '{}',
    event(add('server/api/profile.get.ts', 'code'), 'Stop'),
    event(add('server/api/profile.get.ts', 'code'), pre, 'unknown'),
    event("Set-Content -Path 'server/api/profile.get.ts' -Value fixture", post, 'Bash'),
    JSON.stringify({ hook_event_name: pre, cwd, tool_name: 'apply_patch', tool_input: { command: 123 } }),
    event(add('server/api/profile.get.ts', 'x'.repeat(1024 * 1024))),
  ])('завершает обработку неизвестного или некорректного входа без вывода', (input) => {
    expect(run(input)).toBe('');
  });
});
