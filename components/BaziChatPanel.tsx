'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AI_PROVIDER_CHOICES,
  DEFAULT_AI_PROVIDER_CHOICE,
  getAiProviderLabel,
  type AiProviderChoice,
} from '@/lib/ai/provider-options';
import { readStoredAiProviderChoice, writeStoredAiProviderChoice } from '@/lib/ai/provider-storage';
import { getAiResponseErrorMessage } from '@/lib/ai/client-errors';
import { readTextEventStream, shouldFlushAssistantText } from '@/lib/ai/sse-client';
import {
  appendBaziTimingContext,
  getBaziNatalChatKey,
  getBaziTimingChatKey,
  getBaziTimingContextLabel,
  toBaziApiMessages,
  type BaziChatMessage,
} from '@/lib/bazi/chat-context';
import { getAllBaziClassicPassages, getAllBaziClassicSources } from '@/lib/bazi/classics';
import type { BaziChart } from '@/lib/bazi/types';

interface MarkdownBlock {
  type: 'heading' | 'paragraph' | 'quote' | 'list' | 'divider';
  text?: string;
  items?: string[];
}

interface BaziChatPanelProps {
  chart: BaziChart;
  draftPrompt?: string;
  draftPromptId?: number;
  draftAutoSend?: boolean;
  selectedProvider?: AiProviderChoice;
  onProviderChange?: (provider: AiProviderChoice) => void;
}

const PRESET_QUESTIONS = [
  '请做八字总览，重点看日主和五行气势',
  '我的事业财运结构怎么理解？',
  '感情关系里要注意什么沟通模式？',
  '这个八字的五行分布和岁运节奏怎么理解？',
];

const AI_CAPABILITY_NOTES = [
  '结合当前命盘',
  '参考岁运与五行',
  '保留依据边界',
];
function parseAssistantMarkdown(content: string): MarkdownBlock[] {
  const blocks: MarkdownBlock[] = [];
  const paragraph: string[] = [];
  let list: string[] = [];

  const flushParagraph = () => {
    if (!paragraph.length) return;
    blocks.push({ type: 'paragraph', text: paragraph.join(' ') });
    paragraph.length = 0;
  };
  const flushList = () => {
    if (!list.length) return;
    blocks.push({ type: 'list', items: list });
    list = [];
  };

  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) {
      flushParagraph();
      flushList();
      continue;
    }
    if (/^-{3,}$/.test(trimmed)) {
      flushParagraph();
      flushList();
      blocks.push({ type: 'divider' });
      continue;
    }
    const heading = trimmed.match(/^#{1,3}\s+(.+)$/);
    if (heading) {
      flushParagraph();
      flushList();
      blocks.push({ type: 'heading', text: heading[1] });
      continue;
    }
    if (trimmed.startsWith('>')) {
      flushParagraph();
      flushList();
      blocks.push({ type: 'quote', text: trimmed.replace(/^>\s?/, '') });
      continue;
    }
    const listItem = trimmed.match(/^[-*]\s+(.+)$/);
    if (listItem) {
      flushParagraph();
      list.push(listItem[1]);
      continue;
    }
    paragraph.push(trimmed);
  }

  flushParagraph();
  flushList();
  return blocks;
}

function InlineText({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\*\*[^*]+\*\*)/g).map((part, index) => {
        if (part.startsWith('**') && part.endsWith('**')) {
          return <strong key={`${part}-${index}`}>{part.slice(2, -2)}</strong>;
        }
        return part;
      })}
    </>
  );
}

function AssistantMarkdown({ content }: { content: string }) {
  const blocks = parseAssistantMarkdown(content);
  return (
    <>
      {blocks.map((block, index) => {
        if (block.type === 'heading') {
          return <h4 key={`${block.type}-${index}`}><InlineText text={block.text ?? ''} /></h4>;
        }
        if (block.type === 'quote') {
          return <blockquote key={`${block.type}-${index}`}><InlineText text={block.text ?? ''} /></blockquote>;
        }
        if (block.type === 'list') {
          return (
            <ul key={`${block.type}-${index}`}>
              {(block.items ?? []).map((item, itemIndex) => (
                <li key={`${item}-${itemIndex}`}><InlineText text={item} /></li>
              ))}
            </ul>
          );
        }
        if (block.type === 'divider') {
          return <hr key={`${block.type}-${index}`} />;
        }
        return <p key={`${block.type}-${index}`}><InlineText text={block.text ?? ''} /></p>;
      })}
    </>
  );
}

function AssistantLoading() {
  return (
    <div className="bazi-ai-loading">
      <p>正在整理解读；若智能解读暂时不可用，会先给出基础解读。</p>
      <span />
      <span />
    </div>
  );
}

async function copyText(text: string) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // Fall through to the textarea fallback.
    }
  }

  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.left = '-9999px';
  textarea.style.top = '0';
  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();
  document.execCommand('copy');
  textarea.remove();
}

export default function BaziChatPanel({
  chart,
  draftPrompt,
  draftPromptId = 0,
  draftAutoSend = false,
  selectedProvider: selectedProviderProp,
  onProviderChange,
}: BaziChatPanelProps) {
  const [messages, setMessages] = useState<BaziChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [localSelectedProvider, setLocalSelectedProvider] = useState<AiProviderChoice>(DEFAULT_AI_PROVIDER_CHOICE);
  const [provider, setProvider] = useState('');
  const [providerNote, setProviderNote] = useState('');
  const [providerModel, setProviderModel] = useState('');
  const [chatError, setChatError] = useState('');
  const [copiedMessageIndex, setCopiedMessageIndex] = useState<number | null>(null);
  const panelRef = useRef<HTMLElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const abortReasonRef = useRef<'idle' | 'reset' | 'user' | 'context'>('idle');
  const autoSentDraftRef = useRef(0);
  const natalChartKey = useMemo(() => getBaziNatalChatKey(chart), [chart]);
  const timingChartKey = useMemo(() => getBaziTimingChatKey(chart), [chart]);
  const timingContextLabel = useMemo(() => getBaziTimingContextLabel(chart), [chart]);
  const previousTimingKeyRef = useRef(timingChartKey);
  const classicContext = useMemo(() => ({
    sourceCount: getAllBaziClassicSources().length,
    passageCount: getAllBaziClassicPassages().length,
  }), []);
  const selectedProvider = selectedProviderProp ?? localSelectedProvider;

  useEffect(() => {
    if (selectedProviderProp) return;
    setLocalSelectedProvider(readStoredAiProviderChoice());
  }, [selectedProviderProp]);

  const handleProviderChange = (value: AiProviderChoice) => {
    if (loading) return;
    if (onProviderChange) {
      onProviderChange(value);
      return;
    }
    setLocalSelectedProvider(value);
    writeStoredAiProviderChoice(value);
  };

  useEffect(() => {
    if (abortRef.current) {
      abortReasonRef.current = 'reset';
      abortRef.current.abort();
      abortRef.current = null;
    }
    setMessages([]);
    setProvider('');
    setProviderNote('');
    setProviderModel('');
    setChatError('');
    setCopiedMessageIndex(null);
    setLoading(false);
    previousTimingKeyRef.current = timingChartKey;
  }, [natalChartKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (previousTimingKeyRef.current === timingChartKey) return;
    previousTimingKeyRef.current = timingChartKey;

    if (abortRef.current) {
      abortReasonRef.current = 'context';
      abortRef.current.abort();
      abortRef.current = null;
    }
    setMessages(previous => appendBaziTimingContext(previous, timingContextLabel));
    setProvider('context-updated');
    setProviderNote('');
    setProviderModel('');
    setChatError('');
    setCopiedMessageIndex(null);
    setLoading(false);
  }, [timingChartKey, timingContextLabel]);

  useEffect(() => () => {
    if (abortRef.current) {
      abortReasonRef.current = 'reset';
      abortRef.current.abort();
      abortRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages]);

  const sendMessage = async (text: string) => {
    if (!text.trim() || loading) return;
    if (abortRef.current) {
      abortReasonRef.current = 'reset';
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;
    abortReasonRef.current = 'idle';
    const userMsg: BaziChatMessage = { role: 'user', content: text.trim() };
    setMessages(prev => [...prev, userMsg, { role: 'assistant', content: '' }]);
    setInput('');
    setLoading(true);
    setProvider('connecting');
    setProviderNote('');
    setProviderModel('');
    setChatError('');
    let assistantText = '';

    try {
      const res = await fetch('/api/bazi/interpret', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          birthInfo: chart.birthInfo,
          targetYear: chart.luck.currentYear,
          targetMonth: chart.luck.currentMonth,
          targetDay: chart.luck.currentDay,
          targetHour: chart.luck.currentHour,
          targetMinute: chart.luck.currentMinute,
          provider: selectedProvider,
          messages: toBaziApiMessages([...messages, userMsg]),
        }),
      });
      if (!res.ok) throw new Error(getAiResponseErrorMessage(res, '解读暂时没有完成，请稍后重试。'));
      if (!res.body) throw new Error('没有收到可读的解读内容，请稍后重试。');
      setProvider(res.headers.get('X-AI-Provider') ?? '');
      setProviderNote(res.headers.get('X-AI-Degraded-Reason') ?? '');
      setProviderModel(res.headers.get('X-AI-Model') ?? '');

      let displayedText = '';
      const flushAssistantText = (force = false) => {
        if (!shouldFlushAssistantText(assistantText, displayedText, force)) return;
        displayedText = assistantText;
        setMessages(prev => {
          const updated = [...prev];
          updated[updated.length - 1] = { role: 'assistant', content: displayedText };
          return updated;
        });
      };

      await readTextEventStream(res.body, delta => {
        if (controller.signal.aborted) return;
        assistantText += delta;
        flushAssistantText();
      });
      flushAssistantText(true);
      if (!assistantText && !controller.signal.aborted) {
        setChatError('本次没有整理出可读内容，可以换一个问题再试。');
        setMessages(prev => {
          const last = prev[prev.length - 1];
          if (last?.role === 'assistant' && !last.content) return prev.slice(0, -1);
          return prev;
        });
      }
    } catch (error) {
      if (controller.signal.aborted) {
        if (String(abortReasonRef.current) === 'user') {
          setProvider('request-cancelled');
          setProviderNote('');
          setProviderModel('');
          setChatError('已停止本次解读，可以调整问题后再问。');
          setMessages(prev => {
            const last = prev[prev.length - 1];
            if (last?.role === 'assistant' && !last.content) return prev.slice(0, -1);
            return prev;
          });
        }
        return;
      }
      setProvider('request-error');
      setProviderNote('');
      setProviderModel('');
      setChatError(assistantText
        ? '连接中断，已保留收到的解读内容。可以重新提问补全。'
        : error instanceof Error
        ? error.message
        : '解读暂时没有完成。排盘结果仍可正常查看，请稍后重试。');
      setMessages(prev => {
        const last = prev[prev.length - 1];
        if (last?.role === 'assistant' && !last.content) return prev.slice(0, -1);
        return prev;
      });
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        abortReasonRef.current = 'idle';
        setLoading(false);
      }
    }
  };

  const handleStop = () => {
    if (!abortRef.current) return;
    abortReasonRef.current = 'user';
    abortRef.current.abort();
  };

  const handleClear = () => {
    if (abortRef.current) {
      abortReasonRef.current = 'reset';
      abortRef.current.abort();
      abortRef.current = null;
    }
    setMessages([]);
    setInput('');
    setProvider('');
    setProviderNote('');
    setProviderModel('');
    setChatError('');
    setCopiedMessageIndex(null);
    setLoading(false);
  };

  const handleCopyMessage = async (index: number, content: string) => {
    await copyText(content);
    setCopiedMessageIndex(index);
    window.setTimeout(() => setCopiedMessageIndex(null), 1600);
  };

  useEffect(() => {
    if (!draftPrompt || draftPromptId === 0) return;
    setInput(draftPrompt);
    panelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
      if (draftAutoSend && autoSentDraftRef.current !== draftPromptId) {
        autoSentDraftRef.current = draftPromptId;
        sendMessage(draftPrompt);
      }
    }, 180);
    return () => window.clearTimeout(timer);
  // sendMessage intentionally stays out: draftPromptId is the interaction boundary.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftPrompt, draftPromptId, draftAutoSend]);

  const selectedProviderLabel = getAiProviderLabel(selectedProvider);
  const providerLabel = provider === 'local-fallback'
    ? providerNote === 'provider-timeout'
      ? '基础解读 · 稍后可重试'
      : providerNote === 'provider-error'
      ? '基础解读 · 稍后可重试'
      : providerNote === 'missing-api-config'
        ? '基础解读'
        : '基础解读'
    : provider === 'connecting'
      ? '正在整理'
    : provider === 'request-cancelled'
      ? '已停止'
    : provider === 'request-error'
      ? '暂未完成'
    : provider === 'context-updated'
      ? '观察时刻已更新'
    : provider ? getAiProviderLabel(provider) || '智能解读' : '待提问';
  const providerDescription = provider === 'local-fallback'
    ? providerNote === 'provider-timeout'
      ? '智能解读响应较慢，本次先根据四柱、岁运和依据摘录给出基础解读。'
      : providerNote === 'provider-error'
      ? '智能解读暂时不可用，本次先根据四柱、岁运和依据摘录给出基础解读。'
      : '本次先根据四柱、岁运和依据摘录给出基础解读。'
    : provider === 'connecting'
      ? '正在整理命盘解读；若等待时间较长，会先返回基础解读。'
    : provider === 'request-cancelled'
      ? '本次请求已停止，当前命盘结果不受影响。'
    : provider === 'request-error'
      ? '刚才的解读没有完成；命盘和依据摘录仍可继续查看。'
    : provider === 'context-updated'
      ? '原对话已保留；下一次提问会按新的观察时刻重新合参。'
    : provider
      ? '本次解读会受当前命盘、岁运和依据边界约束。'
      : `当前使用 ${selectedProviderLabel}。可以围绕事业、感情、流年、大运继续追问。`;
  const canClear = messages.length > 0 || Boolean(chatError);
  const chartContextText = chart.elementBasis === 'three-pillars-estimate'
    ? '命盘已生成。因时辰不详，解读会以年、月、日三柱为主要依据；暂排时柱只作占位，不作确定判断。'
    : '命盘已生成。解读会结合四柱、十神、藏干、五行气势和岁运提示继续展开。';

  return (
    <section ref={panelRef} id="bazi-ai" className="bazi-ai-panel">
      <div className="bazi-ai-head">
        <div>
          <span>智能解读 · {classicContext.sourceCount} 源 {classicContext.passageCount} 摘录</span>
          <strong>八字追问</strong>
          <p>{providerDescription}</p>
          <small className="bazi-ai-privacy">外部模型仅接收脱敏盘面摘要、依据摘录与当前提问，不发送姓名和出生地点。</small>
        </div>
        <div className="bazi-ai-tools">
          <div className="ai-provider-switch bazi-provider-switch" aria-label="选择智能解读模型">
            {AI_PROVIDER_CHOICES.map(choice => (
              <button
                key={choice.id}
                type="button"
                aria-pressed={selectedProvider === choice.id}
                data-active={selectedProvider === choice.id}
                onClick={() => handleProviderChange(choice.id)}
                disabled={loading}
                title={choice.hint}
              >
                <strong>{choice.shortLabel}</strong>
                <span>{choice.hint}</span>
              </button>
            ))}
          </div>
          <div className="bazi-ai-status">
            <em>{providerLabel}</em>
            {providerModel && <small>{providerModel}</small>}
            {canClear && !loading && (
              <button type="button" onClick={handleClear}>清空</button>
            )}
          </div>
        </div>
      </div>

      <div ref={scrollRef} className="bazi-ai-messages">
        {chatError && (
          <div className="bazi-ai-error" role="alert">
            {chatError}
          </div>
        )}
        {messages.length === 0 && (
          <div className="bazi-ai-empty">
            <strong>{chart.dayMaster.title}</strong>
            <p>{chartContextText}</p>
            <div className="bazi-ai-capabilities" aria-label="八字智能解读能力说明">
              {AI_CAPABILITY_NOTES.map(note => <span key={note}>{note}</span>)}
            </div>
          </div>
        )}

        <AnimatePresence>
          {messages.map((message, index) => message.role === 'context' ? (
            <motion.div
              key={`${message.role}-${index}`}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              className="bazi-ai-context-shift"
              role="status"
            >
              <span>{message.content}</span>
            </motion.div>
          ) : (
            <motion.div
              key={`${message.role}-${index}`}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              className="bazi-ai-message"
              data-role={message.role}
            >
              <span>{message.role === 'user' ? '你' : '玄枢'}</span>
              <div className="bazi-ai-message-body">
                {loading && index === messages.length - 1 && message.role === 'assistant' && !message.content ? (
                  <AssistantLoading />
                ) : message.role === 'assistant' ? (
                  <AssistantMarkdown content={message.content} />
                ) : (
                  <p>{message.content}</p>
                )}
                {loading && index === messages.length - 1 && message.role === 'assistant' && <i />}
              </div>
              {message.role === 'assistant' && message.content && (
                <button
                  type="button"
                  className="bazi-ai-copy"
                  onClick={() => handleCopyMessage(index, message.content)}
                >
                  {copiedMessageIndex === index ? '已复制' : '复制'}
                </button>
              )}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {messages.length === 0 && (
        <div className="bazi-ai-presets">
          {PRESET_QUESTIONS.map(question => (
            <button key={question} type="button" onClick={() => sendMessage(question)} disabled={loading}>
              {question}
            </button>
          ))}
        </div>
      )}

      <div className="bazi-ai-input">
        <textarea
          ref={inputRef}
          rows={input.length > 80 ? 3 : 2}
          value={input}
          onChange={event => setInput(event.target.value)}
          onKeyDown={event => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              sendMessage(input);
            }
          }}
          disabled={loading}
          placeholder="追问：比如事业财运、感情、流年、大运..."
        />
        <button
          type="button"
          onClick={loading ? handleStop : () => sendMessage(input)}
          disabled={!loading && !input.trim()}
        >
          {loading ? '停止' : '解读'}
        </button>
      </div>
    </section>
  );
}
