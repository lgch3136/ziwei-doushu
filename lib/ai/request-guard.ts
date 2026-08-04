import { timingSafeEqual } from 'node:crypto';

import { isCodexProvider, type AiProviderChoice } from './provider-options';

const ACCESS_COOKIE = 'xuanshu-ai-access';
const RATE_WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_WINDOW = 10;
const MAX_ACTIVE_REQUESTS = 2;
const MAX_ACTIVE_CODEX_REQUESTS = 1;
const requestTimes = new Map<string, number[]>();
let activeRequests = 0;
let activeCodexRequests = 0;

function parseCookies(header: string | null) {
  const cookies = new Map<string, string>();
  for (const entry of (header ?? '').split(';')) {
    const index = entry.indexOf('=');
    if (index < 0) continue;
    cookies.set(entry.slice(0, index).trim(), decodeURIComponent(entry.slice(index + 1).trim()));
  }
  return cookies;
}

function secureEqual(left: string, right: string) {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}

function isSameOrigin(request: Request) {
  const origin = request.headers.get('origin');
  if (!origin) return false;
  try {
    const requestHost = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim()
      || request.headers.get('host')?.trim()
      || new URL(request.url).host;
    return new URL(origin).host === requestHost;
  } catch {
    return false;
  }
}

function hasCodexAccess(request: Request) {
  const expected = process.env.XUANSHU_AI_ACCESS_TOKEN?.trim();
  if (!expected) return false;
  const actual = parseCookies(request.headers.get('cookie')).get(ACCESS_COOKIE) ?? '';
  return Boolean(actual) && secureEqual(actual, expected);
}

function clientKey(request: Request, provider: AiProviderChoice) {
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return `${forwarded || request.headers.get('user-agent')?.slice(0, 80) || 'local'}:${provider}`;
}

function consumeRateSlot(key: string) {
  const now = Date.now();
  const recent = (requestTimes.get(key) ?? []).filter(time => now - time < RATE_WINDOW_MS);
  if (recent.length >= MAX_REQUESTS_PER_WINDOW) {
    requestTimes.set(key, recent);
    return false;
  }
  recent.push(now);
  requestTimes.set(key, recent);
  return true;
}

function denied(message: string, status: number, code: string) {
  return new Response(message, {
    status,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'X-AI-Error': code,
    },
  });
}

export async function readBoundedJson(request: Request, maxBytes = 128_000) {
  const declaredLength = Number(request.headers.get('content-length'));
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    return { ok: false, error: denied('请求内容过长', 413, 'request-too-large') } as const;
  }

  const reader = request.body?.getReader();
  const decoder = new TextDecoder();
  let text = '';
  let receivedBytes = 0;
  if (reader) {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      receivedBytes += value.byteLength;
      if (receivedBytes > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return { ok: false, error: denied('请求内容过长', 413, 'request-too-large') } as const;
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
  }

  try {
    return { ok: true, value: JSON.parse(text) as unknown } as const;
  } catch {
    return { ok: false, error: denied('请求格式不正确', 400, 'invalid-json') } as const;
  }
}

export async function withAiRequestGuard<T>(
  request: Request,
  provider: AiProviderChoice,
  task: () => Promise<T>,
): Promise<{ value: T } | { error: Response }> {
  if (!isSameOrigin(request)) {
    return { error: denied('智能解读只接受当前页面发起的请求', 403, 'same-origin-required') };
  }
  if (isCodexProvider(provider) && !hasCodexAccess(request)) {
    return { error: denied('这台设备还没有 GPT 使用权限，请在 Mac 上通过玄枢开关复制手机地址，并用当前设备打开一次', 403, 'codex-access-required') };
  }
  if (!consumeRateSlot(clientKey(request, provider))) {
    return { error: denied('请求较频繁，请稍后再试', 429, 'rate-limited') };
  }

  const codex = isCodexProvider(provider);
  if (activeRequests >= MAX_ACTIVE_REQUESTS || (codex && activeCodexRequests >= MAX_ACTIVE_CODEX_REQUESTS)) {
    return { error: denied('智能解读正在处理上一条问题，请稍后再试', 429, 'provider-busy') };
  }

  activeRequests += 1;
  if (codex) activeCodexRequests += 1;
  try {
    return { value: await task() };
  } finally {
    activeRequests -= 1;
    if (codex) activeCodexRequests -= 1;
  }
}

export const AI_ACCESS_COOKIE = ACCESS_COOKIE;
