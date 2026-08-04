'use client';
import { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  AI_PROVIDER_CHOICES,
  DEFAULT_AI_PROVIDER_CHOICE,
  getAiProviderLabel,
  type AiProviderChoice,
} from '@/lib/ai/provider-options';
import { readStoredAiProviderChoice, writeStoredAiProviderChoice } from '@/lib/ai/provider-storage';
import { readTextEventStream, shouldFlushAssistantText } from '@/lib/ai/sse-client';
import type { ZiweiChart } from '@/lib/ziwei/types';

interface Message {
  role: 'user' | 'assistant';
  content: string;
}

interface ChatPanelProps {
  chart: ZiweiChart;
}

const PRESET_QUESTIONS = [
  '我的整体命格如何？性格特点是什么？',
  '我的感情婚姻运势如何？',
  '我的事业财运如何？适合什么方向？',
  '我现在的大限运势如何？',
  '我的健康需要注意什么？',
  '今年的流年运势如何？',
];
export default function ChatPanel({ chart }: ChatPanelProps) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [selectedProvider, setSelectedProvider] = useState<AiProviderChoice>(DEFAULT_AI_PROVIDER_CHOICE);
  const [providerLabel, setProviderLabel] = useState('待提问');
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSelectedProvider(readStoredAiProviderChoice());
  }, []);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  const handleProviderChange = (value: AiProviderChoice) => {
    if (loading) return;
    setSelectedProvider(value);
    writeStoredAiProviderChoice(value);
    setProviderLabel('待提问');
  };

  const sendMessage = async (text: string) => {
    if (!text.trim() || loading) return;
    const userMsg: Message = { role: 'user', content: text };
    setMessages(prev => [...prev, userMsg]);
    setInput('');
    setLoading(true);
    setProviderLabel(`正在用 ${getAiProviderLabel(selectedProvider)} 整理`);

    try {
      const res = await fetch('/api/interpret', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chart, provider: selectedProvider, messages: [...messages, userMsg] }),
      });

      if (!res.ok) throw new Error('请求失败');
      if (!res.body) throw new Error('无响应流');
      setProviderLabel(getAiProviderLabel(res.headers.get('X-AI-Provider') ?? selectedProvider) || '智能解读');

      let assistantText = '';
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

      setMessages(prev => [...prev, { role: 'assistant', content: '' }]);

      await readTextEventStream(res.body, delta => {
        assistantText += delta;
        flushAssistantText();
      });
      flushAssistantText(true);
    } catch {
      setProviderLabel('暂未完成');
      setMessages(prev => [...prev, {
        role: 'assistant',
        content: '解读暂时没有完成，命盘仍可正常查看，请稍后重试。',
      }]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col h-full rounded-xl overflow-hidden card-glass">
      {/* 标题 */}
      <div className="px-4 py-3 flex-shrink-0" style={{ borderBottom: '1px solid var(--t-border)' }}>
        <div className="chart-ai-head">
          <div>
            <h3 className="text-xs font-medium tracking-widest" style={{ color: 'var(--t-gold)' }}>智能命盘解读</h3>
            <p className="text-[10px] mt-0.5" style={{ color: 'var(--t-faint)' }}>
              {providerLabel} · 命盘结构与本地资料索引
            </p>
            <p className="text-[10px] mt-1" style={{ color: 'var(--t-faint)' }}>外部模型仅接收脱敏盘面摘要与提问，不发送姓名、出生日期和地点。</p>
          </div>
          <div className="ai-provider-switch chart-ai-provider-switch" aria-label="选择智能解读模型">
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

      {/* 消息列表 */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-3 min-h-0">
        {messages.length === 0 && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-center py-8">
            <div className="text-4xl mb-3" style={{ color: 'var(--t-gold)', opacity: 0.15 }}>✦</div>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--t-faint)' }}>
              命盘已生成，可直接提问<br />
              或从下方选择常见问题开始解读
            </p>
          </motion.div>
        )}

        <AnimatePresence>
          {messages.map((msg, i) => (
            <motion.div
              key={i}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className="max-w-[85%] rounded-xl px-3.5 py-2.5 text-sm leading-relaxed"
                style={msg.role === 'user' ? {
                  background: 'rgba(130,200,220,0.10)',
                  border: '1px solid rgba(130,200,220,0.22)',
                  color: 'var(--t-gold)',
                } : {
                  background: 'var(--t-card)',
                  border: '1px solid var(--t-border)',
                  color: 'var(--t-text)',
                }}
              >
                {msg.role === 'assistant' && (
                  <div className="text-[10px] mb-1" style={{ color: 'var(--t-faint)' }}>命理师 ·</div>
                )}
                <div className="whitespace-pre-wrap text-xs leading-relaxed">
                  {msg.content}
                  {loading && i === messages.length - 1 && msg.role === 'assistant' && (
                    <span className="inline-block w-1.5 h-3 ml-0.5 animate-pulse" style={{ background: 'var(--t-gold)', opacity: 0.6 }} />
                  )}
                </div>
              </div>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* 预设问题 */}
      {messages.length === 0 && (
        <div className="px-3 pb-2 flex-shrink-0">
          <div className="grid grid-cols-2 gap-1.5">
            {PRESET_QUESTIONS.map((q, i) => (
              <button
                key={i}
                onClick={() => sendMessage(q)}
                disabled={loading}
                className="text-left text-[10px] rounded-lg px-2.5 py-2 transition-all line-clamp-2"
                style={{
                  color: 'var(--t-text2)',
                  border: '1px solid var(--t-border)',
                  background: 'transparent',
                }}
                onMouseEnter={e => {
                  e.currentTarget.style.borderColor = 'rgba(130,200,220,0.34)';
                  e.currentTarget.style.color = 'var(--t-gold)';
                }}
                onMouseLeave={e => {
                  e.currentTarget.style.borderColor = 'var(--t-border)';
                  e.currentTarget.style.color = 'var(--t-text2)';
                }}
              >
                {q}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 输入框 */}
      <div className="px-3 pb-3 pt-2 flex-shrink-0" style={{ borderTop: '1px solid var(--t-border)' }}>
        <div className="flex gap-2">
          <input
            type="text"
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && !e.shiftKey && sendMessage(input)}
            placeholder="输入问题，如：我的感情运势如何？"
            disabled={loading}
            className="flex-1 rounded-lg px-3 py-2 text-xs focus:outline-none transition-colors"
            style={{
              background: 'var(--t-card)',
              border: '1px solid var(--t-border)',
              color: 'var(--t-text)',
            }}
          />
          <button
            onClick={() => sendMessage(input)}
            disabled={loading || !input.trim()}
            className="px-3 py-2 rounded-lg text-xs font-medium transition-all disabled:opacity-30 disabled:cursor-not-allowed"
            style={{
              background: 'rgba(130,200,220,0.15)',
              border: '1px solid rgba(130,200,220,0.25)',
              color: 'var(--t-gold)',
            }}
          >
            解读
          </button>
        </div>
      </div>
    </div>
  );
}
