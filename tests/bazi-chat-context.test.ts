import { describe, expect, it } from 'vitest';
import { generateBaziChart } from '../lib/bazi/algorithm';
import {
  appendBaziTimingContext,
  getBaziNatalChatKey,
  getBaziTimingChatKey,
  getBaziTimingContextLabel,
  toBaziApiMessages,
  type BaziChatMessage,
} from '../lib/bazi/chat-context';

function makeChart(targetDay: number) {
  return generateBaziChart({
    year: 1987,
    month: 7,
    day: 18,
    hour: 9,
    clockHour: 16,
    clockMinute: 5,
    gender: 'male',
    province: '江苏省',
    city: '南京',
    longitude: 118.8,
    targetYear: 2026,
    targetMonth: 8,
    targetDay,
    targetHour: 9,
    targetMinute: 30,
  });
}

describe('bazi chat context', () => {
  it('keeps the conversation identity when only the observation time changes', () => {
    const first = makeChart(13);
    const second = makeChart(14);

    expect(getBaziNatalChatKey(second)).toBe(getBaziNatalChatKey(first));
    expect(getBaziTimingChatKey(second)).not.toBe(getBaziTimingChatKey(first));
    expect(getBaziTimingContextLabel(second)).toContain('2026年8月14日 09:30');
  });

  it('preserves messages and marks the new observation context', () => {
    const messages: BaziChatMessage[] = [
      { role: 'user', content: '请看这个时刻。' },
      { role: 'assistant', content: '先按当前时刻分析。' },
    ];
    const context = '观察时刻已更新为 2026年8月14日 09:30。';
    const updated = appendBaziTimingContext(messages, context);

    expect(updated).toEqual([...messages, { role: 'context', content: context }]);
    expect(toBaziApiMessages(updated).at(-1)).toEqual({
      role: 'user',
      content: `[观察时刻变更] ${context}`,
    });
  });

  it('replaces a pending placeholder and coalesces repeated time changes', () => {
    const pending: BaziChatMessage[] = [
      { role: 'user', content: '请看这个时刻。' },
      { role: 'assistant', content: '' },
    ];
    const first = appendBaziTimingContext(pending, '切换到 13 日');
    const second = appendBaziTimingContext(first, '切换到 14 日');

    expect(second).toEqual([
      { role: 'user', content: '请看这个时刻。' },
      { role: 'context', content: '切换到 14 日' },
    ]);
  });

  it('does not create a context marker before the first question', () => {
    expect(appendBaziTimingContext([], '切换到 14 日')).toEqual([]);
  });
});
