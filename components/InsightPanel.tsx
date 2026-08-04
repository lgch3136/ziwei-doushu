'use client';
import { useState, useRef, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  AI_PROVIDER_CHOICES,
  DEFAULT_AI_PROVIDER_CHOICE,
  getAiProviderLabel,
  type AiProviderChoice,
} from '@/lib/ai/provider-options';
import { getAiResponseErrorMessage } from '@/lib/ai/client-errors';
import { readStoredAiProviderChoice, writeStoredAiProviderChoice } from '@/lib/ai/provider-storage';
import { readTextEventStream, shouldFlushAssistantText } from '@/lib/ai/sse-client';
import {
  buildPalaceInsightDraft,
  buildSiHuaInsightDraft,
  buildStarInsightDraft,
  type ZiweiInsightDraft,
  type ZiweiSelectedStar,
} from '@/lib/ziwei/insight-prompts';
import type { ZiweiChart, Palace } from '@/lib/ziwei/types';
import type { TimeView, ZiweiReadingContext } from './TimeNav';

interface Message {
  role: 'user' | 'assistant';
  content: string;
  hidden?: boolean; // don't show user bubble for auto/topic messages
}

interface SelectedSiHua {
  starName: string;
  siHua: string;
  view: TimeView;
}

export type SelectedStarContext = ZiweiSelectedStar;

interface InsightPanelProps {
  chart: ZiweiChart;
  readingContext?: ZiweiReadingContext | null;
  selectedPalace?: Palace | null;
  selectedSiHua?: SelectedSiHua | null;
  selectedStar?: SelectedStarContext | null;
}

const TOPICS = [
  { key: 'overview',     label: '命格' },
  { key: 'love',        label: '感情' },
  { key: 'career',      label: '事业' },
  { key: 'wealth',      label: '财运' },
  { key: 'health',      label: '健康' },
  { key: 'personality', label: '性格' },
] as const;

const QUICK_FOLLOWUPS = [
  '当前大限最该注意什么？',
  '今年事业有哪些结构变化？',
  '当前流月、流日与流时怎样逐层触发？',
  '夫妻宫反映哪些沟通模式？',
];

function getCombinedPalacePath(palace: Palace) {
  return [
    palace.originName ? `本${palace.originName}` : '',
    palace.daxianName ? `限${palace.daxianName}` : '',
    palace.liunianName ? `年${palace.liunianName}` : '',
    palace.liuyueName ? `月${palace.liuyueName}` : '',
    palace.liuriName ? `日${palace.liuriName}` : '',
    palace.liushiName ? `时${palace.liushiName}` : '',
  ].filter(Boolean).join(' / ');
}

const TOPIC_PROMPTS: Record<string, string> = {
  overview: `请生成命格总览，按以下结构输出：

**【命格定性】**
用一句话概括这个命盘的核心格局与命主气质。

**【主星结构】**
命宫主星的核心特质。只复述当前命盘与本地资料中可核对的内容，不虚构名家原话。

**【三方四正】**
财、官、迁三宫的联动分析及整体格局。

**【当前大限】**
当下大限触发的主题与值得复盘的事项，不预测确定事件。

**【优势与注意】**
命盘天赋优势，以及需要注意的风险或功课。`,

  love: `请分析感情与关系结构，按以下结构输出：

**【感情格局】**
一句话概括关系表达模式，避免吉凶定性。

**【夫妻宫分析】**
夫妻宫主星、四化及本地资料中可核对的解释。

**【三方联动】**
相关宫位对感情的影响。

**【当前大限关系主题】**
当下大限可能放大的关系主题，不预测婚恋去留或确定节点。

**【实际建议】**
具体可行的感情建议。`,

  career: `请分析事业结构，按以下结构输出：

**【事业格局】**
一句话概括事业表达与资源承接，不替用户决定任职或创业。

**【官禄宫分析】**
官禄宫主星、四化及本地资料中可核对的解释。

**【财帛宫联动】**
财运与事业的关系，财路来源分析。

**【当前大限事业主题】**
当下大限可能放大的事业主题与现实验证点。

**【实际建议】**
可用于自检的方向、工作环境与决策问题。`,

  wealth: `请分析财务结构，按以下结构输出：

**【财运格局】**
一句话概括资源取得与使用模式，不预测收益。

**【财帛宫分析】**
财帛宫主星、四化，财富来源与流动模式。

**【田宅宫（财库）】**
积蓄能力与不动产运势分析。

**【当前大限财务主题】**
当下大限可能放大的资源主题与风险边界。

**【现实自检】**
只给预算、现金流、风险承受力等自检问题，不给投资操作指令。`,

  health: `请分析传统命理中的身心节律象意，按以下结构输出：

**【疾厄宫主星】**
疾厄宫星曜的传统象意，明确不是医学诊断。

**【节律关注】**
只讨论作息、压力与体检意识，不推断疾病、器官问题或健康隐患。

**【大限节律主题】**
只提示可能需要加强自我照顾的生活节律，不预测健康事件或关键时间段。

**【预防建议】**
给出一般性的睡眠、运动、就医与定期体检提醒；已有不适应咨询医生。`,

  personality: `请分析性格表达模式，按以下结构输出：

**【命宫主星性格】**
命宫主星的核心性格特质，只使用当前命盘和本地资料中可核对的内容。

**【三方性格综合】**
财、官、迁三宫对性格的影响，全貌描绘。

**【人际关系模式】**
与他人互动方式、待人处世风格。

**【优势与人生课题】**
天赋优势，以及需要面对的人生功课。`,
};

/** Render AI markdown: **【Title】** → gold header, **bold** → strong */
function AiContent({ text, streaming }: { text: string; streaming?: boolean }) {
  const lines = text.split('\n');
  return (
    <div className="space-y-1">
      {lines.map((line, i) => {
        const sectionMatch = line.match(/^\*\*【(.+?)】\*\*$/);
        if (sectionMatch) {
          return (
            <div key={i} className="pt-3.5 pb-0.5 first:pt-0">
              <span className="text-[12px] font-semibold tracking-wide" style={{ color: 'var(--ac-dim)' }}>
                【{sectionMatch[1]}】
              </span>
            </div>
          );
        }
        if (line.trim() === '') return <div key={i} className="h-1" />;
        const parts = line.split(/\*\*(.+?)\*\*/);
        return (
          <div key={i} className="text-[12px] leading-[1.85]" style={{ color: 'var(--t-text)' }}>
            {parts.map((part, j) =>
              j % 2 === 0
                ? part
                : <strong key={j} className="font-semibold" style={{ color: 'var(--ac-dim)' }}>{part}</strong>
            )}
          </div>
        );
      })}
      {streaming && (
        <span
          className="inline-block w-1.5 h-3 ml-0.5 animate-pulse rounded-sm align-middle"
          style={{ background: 'var(--t-gold)', opacity: 0.6 }}
        />
      )}
    </div>
  );
}

export default function InsightPanel({ chart, readingContext, selectedPalace, selectedSiHua, selectedStar }: InsightPanelProps) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [activeTopic, setActiveTopic] = useState<string>('overview');
  const [draftSource, setDraftSource] = useState<'topic' | 'context'>('topic');
  const [aiSource, setAiSource] = useState('等待选择');
  const [chatError, setChatError] = useState('');
  const [selectedProvider, setSelectedProvider] = useState<AiProviderChoice>(DEFAULT_AI_PROVIDER_CHOICE);
  const [loadingStage, setLoadingStage] = useState<'idle' | 'submitted' | 'connected' | 'receiving'>('idle');
  const [slowLoading, setSlowLoading] = useState(false);
  const [failedPrompt, setFailedPrompt] = useState<{ text: string; hidden: boolean } | null>(null);
  const messagesRef = useRef<Message[]>([]); // always-current copy for closures
  const loadingRef = useRef(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const slowLoadingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const visibleMessages = messages.filter(message => !(message.role === 'user' && message.hidden));
  const loadingStatus = loadingStage === 'receiving'
    ? '正在接收解读'
    : loadingStage === 'connected'
    ? '模型已连接，正在组织内容'
    : '请求已提交，正在连接模型';

  // Keep refs in sync
  useEffect(() => { messagesRef.current = messages; }, [messages]);
  useEffect(() => { loadingRef.current = loading; }, [loading]);

  useEffect(() => {
    setSelectedProvider(readStoredAiProviderChoice());
  }, []);

  useEffect(() => () => {
    if (slowLoadingTimerRef.current) clearTimeout(slowLoadingTimerRef.current);
  }, []);

  const handleProviderChange = (provider: AiProviderChoice) => {
    if (loadingRef.current) return;
    setSelectedProvider(provider);
    setChatError('');
    writeStoredAiProviderChoice(provider);
  };

  // Auto-scroll
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  const contextDraft = useMemo<ZiweiInsightDraft | null>(() => {
    if (selectedStar) return buildStarInsightDraft(selectedStar);
    if (selectedSiHua) return buildSiHuaInsightDraft(chart, selectedSiHua);
    if (selectedPalace) return buildPalaceInsightDraft(selectedPalace);
    return null;
  }, [chart, selectedPalace, selectedSiHua, selectedStar]);

  useEffect(() => {
    setDraftSource(contextDraft ? 'context' : 'topic');
  }, [contextDraft]);

  const topicDraft = useMemo<ZiweiInsightDraft>(() => {
    const topicKey = TOPIC_PROMPTS[activeTopic] ? activeTopic : 'overview';
    const topicLabel = TOPICS.find(topic => topic.key === topicKey)?.label ?? '命格';
    return { label: `主题 · ${topicLabel}`, prompt: TOPIC_PROMPTS[topicKey] };
  }, [activeTopic]);

  const selectedDraft = draftSource === 'context' && contextDraft ? contextDraft : topicDraft;

  const streamResponse = async (
    apiMessages: { role: 'user' | 'assistant'; content: string }[],
    failedTurn: Message,
  ) => {
    let assistantText = '';
    try {
      const res = await fetch('/api/interpret', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          birthInfo: chart.birthInfo,
          provider: selectedProvider,
          messages: apiMessages,
          readingContext,
        }),
      });
      if (!res.ok) throw new Error(getAiResponseErrorMessage(res, '解读暂时没有完成，请稍后重试。'));
      if (!res.body) throw new Error('无响应流');
      setLoadingStage('connected');
      const provider = res.headers.get('X-AI-Provider');
      const model = res.headers.get('X-AI-Model');
      setAiSource(provider && provider !== 'local-fallback'
        ? getAiProviderLabel(model ?? provider) || '智能解读'
        : '基础解读');

      let displayedText = '';
      let receivedFirstDelta = false;
      const flushAssistantText = (force = false) => {
        if (!shouldFlushAssistantText(assistantText, displayedText, force)) return;
        displayedText = assistantText;
        setMessages(prev => {
          const updated = [...prev];
          updated[updated.length - 1] = { role: 'assistant', content: displayedText };
          return updated;
        });
      };

      setMessages(prev => [...prev, { role: 'assistant', content: '' }]);

      await readTextEventStream(res.body, delta => {
        if (!receivedFirstDelta) {
          receivedFirstDelta = true;
          setLoadingStage('receiving');
        }
        assistantText += delta;
        flushAssistantText();
      });
      flushAssistantText(true);
    } catch (error) {
      const message = assistantText
        ? '连接中断，已保留收到的解读内容。可以点击重试补全。'
        : error instanceof Error
        ? error.message
        : '解读暂时没有完成，请稍后重试。';
      setAiSource('解读未连接');
      setChatError(message);
      setFailedPrompt({ text: failedTurn.content, hidden: Boolean(failedTurn.hidden) });
      setMessages(prev => {
        const updated = [...prev];
        if (assistantText && updated.at(-1)?.role === 'assistant') {
          updated[updated.length - 1] = { role: 'assistant', content: assistantText };
          return updated;
        }
        if (updated.at(-1)?.role === 'assistant') updated.pop();
        const last = updated.at(-1);
        if (last?.role === 'user' && last.content === failedTurn.content) updated.pop();
        return updated;
      });
      if (!failedTurn.hidden) setInput(failedTurn.content);
    } finally {
      if (slowLoadingTimerRef.current) clearTimeout(slowLoadingTimerRef.current);
      slowLoadingTimerRef.current = null;
      setLoading(false);
      setLoadingStage('idle');
      setSlowLoading(false);
      loadingRef.current = false;
    }
  };

  const sendMessage = (text: string, hidden = false) => {
    if (!text.trim()) return;
    if (loadingRef.current) return;
    loadingRef.current = true;
    setLoading(true);
    setLoadingStage('submitted');
    setSlowLoading(false);
    setFailedPrompt(null);
    setChatError('');
    setAiSource(`正在连接 ${getAiProviderLabel(selectedProvider)}`);
    if (slowLoadingTimerRef.current) clearTimeout(slowLoadingTimerRef.current);
    slowLoadingTimerRef.current = setTimeout(() => setSlowLoading(true), 8000);

    const userMsg: Message = { role: 'user', content: text, hidden };
    // Capture current messages synchronously via ref (avoids stale closure)
    const apiMessages = [...messagesRef.current, userMsg].map(m => ({
      role: m.role,
      content: m.content,
    }));

    setMessages(prev => [...prev, userMsg]);
    setInput('');
    streamResponse(apiMessages, userMsg);
  };

  const handleTopicClick = (topicKey: string) => {
    if (loadingRef.current) return;
    setActiveTopic(topicKey);
    setDraftSource('topic');
    setChatError('');
  };

  const handleStartReading = () => {
    sendMessage(selectedDraft.prompt, true);
  };

  const handleSend = () => {
    sendMessage(input);
  };

  return (
    <div className="flex flex-col h-full rounded-lg overflow-hidden card-glass">
      <div className="flex-shrink-0 px-4 pt-3.5 pb-3" style={{ borderBottom: '1px solid var(--t-border)' }}>
        <div className="chart-ai-head">
          <div>
            <h3 className="text-xs font-medium tracking-[0.24em]" style={{ color: 'var(--t-gold)' }}>
              命理解读 · 追问
            </h3>
            <p className="text-[11px] mt-1 leading-relaxed" style={{ color: 'var(--t-text2)' }}>
              {loading ? aiSource : `已选择 ${selectedDraft.label}`}。
            </p>
            <p className="text-[10px] mt-1 leading-relaxed" style={{ color: 'var(--t-faint)' }}>
              外部模型仅接收脱敏盘面摘要与提问，不发送姓名、出生日期和地点。
            </p>
            {readingContext && readingContext.view !== 'mingpan' && !selectedPalace?.transitLabel && (
              <p className="chart-active-context mt-2">
                当前解读：{readingContext.label}
              </p>
            )}
            {selectedPalace?.transitLabel && (
              <p className="chart-active-context mt-2">
                {selectedPalace.viewScope === 'hecan'
                  ? `当前：${selectedPalace.transitLabel} · ${getCombinedPalacePath(selectedPalace)}`
                  : `当前：${selectedPalace.transitLabel} · ${selectedPalace.name}落本命${selectedPalace.originName}`}
              </p>
            )}
            {selectedStar && (
              <p className="chart-active-context mt-2">
                当前星曜：{selectedStar.palace.name} · {selectedStar.star.name}
              </p>
            )}
          </div>
          <div className="grid gap-2 justify-items-end">
            <span
              style={{
                border: '1px solid var(--t-border)',
                color: 'var(--t-faint)',
                background: 'var(--t-card)',
              }}
              className="chart-ai-run-status shrink-0 rounded-md px-2 py-1 text-[9px]"
              data-loading={loading}
              role="status"
              aria-live="polite"
            >
              {loading
                ? loadingStage === 'receiving' ? '接收中' : '解读中'
                : selectedPalace?.viewScope === 'hecan'
                ? `合参·${selectedPalace.liushiName ?? selectedPalace.liuriName ?? selectedPalace.liuyueName ?? selectedPalace.liunianName ?? selectedPalace.name}`
                : selectedPalace
                ? selectedPalace.name
                : selectedSiHua
                ? `${selectedSiHua.starName}化${selectedSiHua.siHua}`
                : selectedStar
                ? selectedStar.star.name
                : '总览'}
            </span>
            <div className="ai-provider-switch chart-ai-provider-switch" aria-label="选择紫微解读模型">
              {AI_PROVIDER_CHOICES.map(choice => (
                <button
                  key={choice.id}
                  type="button"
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
          </div>
        </div>
      </div>

      {/* ── Topic buttons ── */}
      <div className="flex-shrink-0 px-2 pt-2.5 pb-2" style={{ borderBottom: '1px solid var(--t-border)' }}>
        <div className="grid grid-cols-6 gap-1">
          {TOPICS.map(t => {
            const isActive = activeTopic === t.key;
            return (
              <button
                key={t.key}
                onClick={() => handleTopicClick(t.key)}
                disabled={loading}
                className="insight-topic-button min-h-11 py-1.5 text-[10px] font-medium rounded-lg transition-all duration-150"
                data-loading={loading && isActive}
                aria-busy={loading && isActive}
                style={{
                  background: isActive ? 'var(--ac-bg)' : 'transparent',
                  border: `1px solid ${isActive ? 'var(--ac-bdr)' : 'var(--t-border)'}`,
                  color: isActive ? 'var(--t-gold)' : 'var(--t-text2)',
                }}
              >
                {t.label}
              </button>
            );
          })}
        </div>
        <div className="chart-reading-action">
          <span>
            <small>待解读</small>
            <strong>{selectedDraft.label}</strong>
          </span>
          <button
            type="button"
            onClick={handleStartReading}
            disabled={loading}
            aria-busy={loading}
          >
            {loading ? '解读中' : '开始解读'}
          </button>
        </div>
      </div>

      {/* ── Messages ── */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-4 min-h-0">

        {chatError && (
          <div className="chart-ai-error" role="alert">
            <div>
              <strong>解读暂未连接</strong>
              <span>{chatError}</span>
            </div>
            {failedPrompt && (
              <button type="button" onClick={() => sendMessage(failedPrompt.text, failedPrompt.hidden)}>重新解读</button>
            )}
          </div>
        )}

        {/* Empty state before first message */}
        {!loading && visibleMessages.length === 0 && (
          <div className="flex flex-col items-center justify-center h-full text-center">
            <div className="text-4xl mb-3" style={{ color: 'var(--t-gold)', opacity: 0.1 }}>✦</div>
            <strong className="text-[13px] font-medium" style={{ color: 'var(--t-text)' }}>{selectedDraft.label}</strong>
            <p className="mt-1 text-[11px]" style={{ color: 'var(--t-faint)', lineHeight: 1.8 }}>内容尚未生成</p>
          </div>
        )}

        {loading && visibleMessages.length === 0 && (
          <div className="chart-ai-loading-state" role="status" aria-live="polite">
            <span className="chart-ai-loading-mark" aria-hidden="true" />
            <strong>{loadingStatus}</strong>
            <p>{slowLoading ? '深度解读需要更长一点时间，页面可继续停留或查看左侧命盘。' : `当前使用 ${getAiProviderLabel(selectedProvider)}`}</p>
            <div aria-hidden="true"><i /><i /><i /></div>
          </div>
        )}

        <AnimatePresence initial={false}>
          {messages.map((msg, i) => {
            if (msg.role === 'user' && msg.hidden) return null;

            if (msg.role === 'user') {
              return (
                <motion.div
                  key={i}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="flex justify-end"
                >
                  <div
                    className="max-w-[85%] rounded-xl px-3 py-2 text-[12px] leading-relaxed"
                    style={{
                      background: 'rgba(130,200,220,0.10)',
                      border: '1px solid rgba(130,200,220,0.22)',
                      color: 'var(--t-gold)',
                    }}
                  >
                    {msg.content}
                  </div>
                </motion.div>
              );
            }

            // Assistant message
            const isLastMsg = i === messages.length - 1;
            return (
              <motion.div
                key={i}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
              >
                <div
                  className="text-[10px] tracking-widest mb-2 flex items-center gap-1.5"
                  style={{ color: 'var(--t-text2)' }}
                >
                  <span style={{ color: 'var(--t-gold)', opacity: 0.4 }}>✦</span>
                  命理解读
                </div>
                {msg.content
                  ? <AiContent text={msg.content} streaming={loading && isLastMsg} />
                  : loading && isLastMsg
                  ? <div className="chart-ai-inline-loading" role="status">{loadingStatus}</div>
                  : null}
              </motion.div>
            );
          })}
        </AnimatePresence>

        {loading && visibleMessages.length > 0 && messages.at(-1)?.role !== 'assistant' && (
          <div className="chart-ai-inline-loading" role="status" aria-live="polite">{loadingStatus}</div>
        )}
      </div>

      {/* ── Input ── */}
      <div className="flex-shrink-0 px-3 pb-3 pt-2" style={{ borderTop: '1px solid var(--t-border)' }}>
        <div className="mb-2 flex flex-wrap gap-1.5">
          {QUICK_FOLLOWUPS.map(q => (
            <button
              key={q}
              type="button"
              onClick={() => sendMessage(q)}
              disabled={loading}
              className="rounded-full px-2.5 py-1 text-[11px] transition-all disabled:opacity-40"
              style={{
                border: '1px solid var(--t-border)',
                color: 'var(--t-text2)',
                background: 'color-mix(in srgb, var(--t-card) 70%, transparent)',
              }}
            >
              {q}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <input
            type="text"
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && !e.shiftKey && handleSend()}
            placeholder="继续追问，如：今年适合换工作吗？"
            disabled={loading}
            className="flex-1 rounded-lg px-3 py-2 text-[12px] focus:outline-none transition-colors"
            style={{
              background: 'var(--t-card)',
              border: '1px solid var(--t-border)',
              color: 'var(--t-text)',
            }}
          />
          <button
            onClick={handleSend}
            disabled={loading || !input.trim()}
            className="px-3 py-2 rounded-lg text-[12px] font-medium transition-all disabled:opacity-30 disabled:cursor-not-allowed"
            style={{
              background: 'rgba(130,200,220,0.15)',
              border: '1px solid rgba(130,200,220,0.25)',
              color: 'var(--t-gold)',
            }}
          >
            {loading ? '…' : '追问'}
          </button>
        </div>
      </div>

    </div>
  );
}
