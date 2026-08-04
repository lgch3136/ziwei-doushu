import type { BaziInsight } from './types';

type InsightPromptTarget = Pick<BaziInsight, 'id' | 'title' | 'summary'>;

const INSIGHT_CLASSIC_QUERY: Record<string, string> = {
  temperament: '性情 日主 五行 气势 调候',
  career: '事业 财官 正财 正官 印 食 大运',
  relationship: '感情 关系 十神 合冲 边界',
  timing: '流年 大运 岁运 调候 触发',
};

export function getBaziInsightClassicQuery(insight?: InsightPromptTarget) {
  if (!insight) return '月令 十神 流年';
  return INSIGHT_CLASSIC_QUERY[insight.id] ?? `${insight.title} 月令 十神`;
}

export function buildBaziInsightAiPrompt(insight: InsightPromptTarget, currentYear?: number) {
  const timingText = currentYear ? `、${currentYear}年大运流年` : '';
  return [
    `请围绕「${insight.title}」做八字专项研读。`,
    `当前主题摘要：${insight.summary}`,
    `请结合四柱、日主、月令、十神、藏干、五行气势${timingText}来说明。`,
    '请分清“本地经典依据”“盘面推导”“现实提醒”，引用古籍时只使用本地资料卡和来源台账，不要伪造成完整原文。',
  ].join('\n');
}
