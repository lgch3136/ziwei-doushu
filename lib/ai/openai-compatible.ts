import { tmpdir } from 'node:os';
import path from 'node:path';

import {
  normalizeCodexReasoningEffort,
  runCodexCliChat,
  textToSseStream,
  type CodexCliConfig,
  type CodexReasoningEffort,
} from './codex-cli';
import { isCodexProvider, type AiProviderChoice } from './provider-options';

export interface AiRuntimeConfig {
  provider: string;
  apiKey?: string;
  baseUrl?: string;
  model: string;
  reasoningEffort?: CodexReasoningEffort;
  transport: 'openai-compatible' | 'codex-cli';
}

export interface AiMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface AiStreamResult {
  stream: ReadableStream<Uint8Array>;
  provider: string;
  model: string;
}

export interface AiStreamOptions {
  provider?: AiProviderChoice;
  signal?: AbortSignal;
  timeoutMs?: number;
}

export class AiProviderTimeoutError extends Error {
  constructor(timeoutMs: number) {
    super(`AI provider timed out after ${timeoutMs}ms`);
    this.name = 'AiProviderTimeoutError';
  }
}

export function isAiProviderTimeoutError(error: unknown) {
  return error instanceof AiProviderTimeoutError
    || (error instanceof Error && error.name === 'AiProviderTimeoutError');
}

const PROVIDER_DEFAULTS: Record<string, { key: string; baseUrl: string; model: string }> = {
  deepseek: {
    key: 'DEEPSEEK_API_KEY',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-v4-flash',
  },
  openai: {
    key: 'OPENAI_API_KEY',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
  },
  kimi: {
    key: 'KIMI_API_KEY',
    baseUrl: 'https://api.moonshot.cn/v1',
    model: 'moonshot-v1-8k',
  },
};

function readCodexConfig(): AiRuntimeConfig {
  return {
    provider: 'codex-cli',
    transport: 'codex-cli',
    model: process.env.CODEX_MODEL?.trim() || process.env.CODEX_CLI_MODEL?.trim() || 'gpt-5.6-sol',
    reasoningEffort: normalizeCodexReasoningEffort(
      process.env.CODEX_REASONING_EFFORT?.trim() || process.env.CODEX_MODEL_REASONING_EFFORT?.trim(),
    ),
    baseUrl: '',
    apiKey: '',
  };
}

function readProviderConfig(provider: string): AiRuntimeConfig | null {
  const normalized = provider.toLowerCase();
  if (isCodexProvider(normalized)) return readCodexConfig();

  const preset = PROVIDER_DEFAULTS[normalized];
  const prefix = normalized.toUpperCase().replace(/[^A-Z0-9]/g, '_');
  const keyName = preset?.key ?? `${prefix}_API_KEY`;
  const apiKey = process.env[keyName];
  if (!apiKey) return null;

  return {
    provider: normalized,
    apiKey,
    baseUrl: (process.env[`${prefix}_BASE_URL`] ?? preset?.baseUrl ?? '').replace(/\/$/, ''),
    model: process.env[`${prefix}_MODEL`] ?? preset?.model ?? '',
    transport: 'openai-compatible',
  };
}

export function getAiRuntimeConfig(provider?: AiProviderChoice): AiRuntimeConfig | null {
  if (provider) return readProviderConfig(provider);

  const explicitProvider = process.env.AI_PROVIDER?.trim();
  if (explicitProvider) return readProviderConfig(explicitProvider);

  for (const provider of ['deepseek', 'openai', 'kimi']) {
    const config = readProviderConfig(provider);
    if (config) return config;
  }

  return null;
}

function makeAbortController(options: AiStreamOptions) {
  const requestController = new AbortController();
  let timeoutId: ReturnType<typeof setTimeout> | undefined;

  const abortFromParent = () => {
    requestController.abort(options.signal?.reason ?? new DOMException('Aborted', 'AbortError'));
  };

  if (options.signal?.aborted) abortFromParent();
  else options.signal?.addEventListener('abort', abortFromParent, { once: true });

  if (options.timeoutMs && options.timeoutMs > 0) {
    timeoutId = setTimeout(() => {
      requestController.abort(new AiProviderTimeoutError(options.timeoutMs ?? 0));
    }, options.timeoutMs);
  }

  const clearResponseTimeout = () => {
    if (!timeoutId) return;
    clearTimeout(timeoutId);
    timeoutId = undefined;
  };

  return {
    requestController,
    clearResponseTimeout,
    cleanup() {
      clearResponseTimeout();
      options.signal?.removeEventListener('abort', abortFromParent);
    },
  };
}

async function requestChatCompletions(config: AiRuntimeConfig, messages: AiMessage[], options: AiStreamOptions) {
  if (!config.apiKey || !config.baseUrl) throw new Error('AI provider config is incomplete');
  const { requestController, clearResponseTimeout, cleanup } = makeAbortController(options);
  const isDeepSeekV4 = config.provider === 'deepseek' && config.model.startsWith('deepseek-v4-');
  const configuredMaxTokens = Number(process.env.DEEPSEEK_MAX_TOKENS);
  const maxTokens = isDeepSeekV4
    ? Number.isFinite(configuredMaxTokens) && configuredMaxTokens >= 2048
      ? Math.min(configuredMaxTokens, 32_768)
      : 16_384
    : 1800;
  const configuredEffort = process.env.DEEPSEEK_REASONING_EFFORT?.trim().toLowerCase();
  const reasoningEffort = configuredEffort === 'max' || configuredEffort === 'xhigh'
    ? 'max'
    : 'high';
  const body: Record<string, unknown> = {
    model: config.model,
    messages,
    stream: true,
    max_tokens: maxTokens,
  };
  if (isDeepSeekV4) {
    body.thinking = { type: 'enabled' };
    body.reasoning_effort = reasoningEffort;
  } else {
    body.temperature = 0.72;
  }

  try {
    const response = await fetch(`${config.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${config.apiKey}`,
        'Content-Type': 'application/json',
      },
      signal: requestController.signal,
      body: JSON.stringify(body),
    });
    // timeoutMs bounds the upstream connection/response-header wait. Once an
    // SSE response begins, keep it alive until completion or client abort.
    clearResponseTimeout();
    return { response, requestController, cleanup };
  } catch (error) {
    const abortReason = requestController.signal.reason;
    cleanup();
    if (isAiProviderTimeoutError(abortReason)) throw abortReason;
    throw error;
  }
}

function getCodexTimeoutMs(options: AiStreamOptions) {
  if (options.timeoutMs && options.timeoutMs > 0) return options.timeoutMs;
  const parsed = Number(process.env.CODEX_CLI_TIMEOUT_MS);
  if (Number.isFinite(parsed) && parsed > 0) return Math.min(parsed, 240_000);
  return 120_000;
}

function toCodexCliConfig(config: AiRuntimeConfig): CodexCliConfig {
  return {
    provider: 'codex-cli',
    command: process.env.CODEX_CLI_PATH?.trim() || process.env.CODEX_COMMAND?.trim() || 'codex',
    model: config.model,
    reasoningEffort: config.reasoningEffort ?? 'high',
    cwd: process.env.CODEX_CLI_CWD?.trim() || path.join(tmpdir(), 'xuanshu-ai-sandbox'),
    includeUserConfig: process.env.CODEX_CLI_INCLUDE_USER_CONFIG === '1',
  };
}

function extractProviderDelta(parsed: unknown) {
  if (!parsed || typeof parsed !== 'object') return { text: '', reasoning: false };
  const event = parsed as {
    type?: string;
    delta?: string | { text?: string };
    choices?: {
      delta?: { content?: string | null; reasoning_content?: string | null };
      message?: { content?: string | null; reasoning_content?: string | null };
    }[];
    output_text?: string;
  };
  if (event.type === 'response.output_text.delta' && typeof event.delta === 'string') {
    return { text: event.delta, reasoning: false };
  }
  if (typeof event.delta === 'object' && typeof event.delta?.text === 'string') {
    return { text: event.delta.text, reasoning: false };
  }
  if (typeof event.output_text === 'string') return { text: event.output_text, reasoning: false };
  const choice = event.choices?.[0];
  const text = choice?.delta?.content ?? choice?.message?.content ?? '';
  const reasoning = choice?.delta?.reasoning_content ?? choice?.message?.reasoning_content ?? '';
  return { text: text ?? '', reasoning: Boolean(reasoning) };
}

function toClientStream(
  response: Response,
  options: AiStreamOptions,
  requestSignal: AbortSignal,
  cleanupRequest: () => void,
) {
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const reader = response.body?.getReader();
  if (!reader) throw new Error('AI provider returned no response body');

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      let buffer = '';
      let closed = false;
      let lastKeepAliveAt = 0;

      const emit = (text: string) => {
        if (!text || closed) return;
        controller.enqueue(encoder.encode(`data: ${JSON.stringify({ delta: { text } })}\n\n`));
      };

      const keepAlive = () => {
        if (closed) return;
        const now = Date.now();
        if (now - lastKeepAliveAt < 2000) return;
        lastKeepAliveAt = now;
        controller.enqueue(encoder.encode(': thinking\n\n'));
      };

      const close = () => {
        if (closed) return;
        closed = true;
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        controller.close();
      };

      const processEvent = (event: string) => {
        const data = event
          .split(/\r?\n/)
          .filter(line => line.startsWith('data:'))
          .map(line => line.slice(5).replace(/^ /, ''))
          .join('\n')
          .trim();
        if (!data) return false;
        if (data === '[DONE]') {
          close();
          return true;
        }
        try {
          const delta = extractProviderDelta(JSON.parse(data));
          if (delta.text) emit(delta.text);
          else if (delta.reasoning) keepAlive();
        } catch {
          // Some compatible providers may send keep-alive text. Ignore it.
        }
        return false;
      };

      const abortStream = () => {
        if (closed) return;
        closed = true;
        reader.cancel().catch(() => undefined);
        controller.error(options.signal?.reason ?? new DOMException('Aborted', 'AbortError'));
      };

      try {
        if (options.signal?.aborted) {
          abortStream();
          return;
        }
        options.signal?.addEventListener('abort', abortStream, { once: true });
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const events = buffer.split(/\r?\n\r?\n/);
          buffer = events.pop() ?? '';

          for (const event of events) {
            if (processEvent(event)) return;
          }
        }
        buffer += decoder.decode();
        if (buffer.trim() && processEvent(buffer)) return;
        close();
      } catch (error) {
        controller.error(requestSignal.reason ?? error);
      } finally {
        options.signal?.removeEventListener('abort', abortStream);
        cleanupRequest();
      }
    },
    async cancel() {
      await reader.cancel().catch(() => undefined);
      cleanupRequest();
    },
  });
}

export async function streamOpenAICompatibleChat(
  messages: AiMessage[],
  options: AiStreamOptions = {},
): Promise<AiStreamResult | null> {
  const config = getAiRuntimeConfig(options.provider);
  if (!config || !config.model) return null;

  if (config.transport === 'codex-cli') {
    const text = await runCodexCliChat(toCodexCliConfig(config), messages, {
      ...options,
      timeoutMs: getCodexTimeoutMs(options),
    });
    return {
      stream: textToSseStream(text, options),
      provider: config.provider,
      model: config.model,
    };
  }

  if (!config.baseUrl) return null;

  const request = await requestChatCompletions(config, messages, options);
  const { response } = request;

  if (!response.ok || !response.body) {
    const errorText = await response.text().catch(() => '').finally(request.cleanup);
    throw new Error(`AI provider failed: ${response.status} ${errorText.slice(0, 180)}`);
  }

  const stream = toClientStream(response, options, request.requestController.signal, request.cleanup);

  return { stream, provider: config.provider, model: config.model };
}
