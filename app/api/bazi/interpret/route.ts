import {
  isAiProviderTimeoutError,
  streamOpenAICompatibleChat,
  type AiMessage,
} from '@/lib/ai/openai-compatible';
import { getAiProviderChoice, isCodexProvider, normalizeAiProviderChoice, type AiProviderChoice } from '@/lib/ai/provider-options';
import { readBoundedJson, withAiRequestGuard } from '@/lib/ai/request-guard';
import { generateBaziChart } from '@/lib/bazi/algorithm';
import { buildBaziLocalReading, compactBaziChart } from '@/lib/bazi/local-reading';
import { parseBaziInterpretRequest, type SanitizedBaziMessage } from '@/lib/bazi/request';
import type { BaziChart } from '@/lib/bazi/types';
import { sseText } from '@/lib/ziwei/local-reading';

function buildBaziAiMessages(chart: BaziChart, rawMessages: SanitizedBaziMessage[]): AiMessage[] {
  const prompt = rawMessages.at(-1)?.content ?? '请做八字总览';
  const localReading = buildBaziLocalReading(chart, prompt, { redactBirth: true });
  const recentMessages = rawMessages.slice(-6).map((message, index) =>
    `${index + 1}. ${message.role === 'assistant' ? 'assistant' : 'user'}: ${message.content}`,
  ).join('\n\n');

  return [
    {
      role: 'system',
      content: [
        '你是“玄枢八字”的子平八字研读助手。',
        '必须基于用户提供的八字 JSON、本地经典依据和用户问题作答，避免泛泛模板。',
        '回答要具体指出四柱、日主、月令、十神、藏干、五行分布与岁运边界。',
        '必须优先复述 structureEvidence 中可核对的月令、同气藏干和透干证据；不得仅凭五行百分比宣布得令、通根、身强身弱或喜用神。',
        '当前五行百分比和 usefulElements 只代表简化的分布与补偏观察，不是完整旺衰、格局、调候或喜用神判定；禁止把它们升级成确定结论。',
        '引用经典时只允许使用本地上下文给出的书名、原则摘要、资料卡原文短摘、编校摘要和来源状态。',
        '只有明确标为“原文短摘”的内容可以按原字引用；标为“编校摘要”的内容必须写成“本地索引将《某书》的原则概括为……”。',
        '禁止把盘面细节、月令专论、口诀或你自己的知识扩写成经典依据；禁止把多条短摘拼接成不存在的原文。',
        '若某来源标记为“需校勘”“需版本比对”“需区分原论与评注”或“OCR”，必须保留这个边界，不得说成本模块已接入完整校勘全文。',
        '具体到该命盘的判断必须标明为“盘面推导”，不要归因给古籍。',
        '若八字 JSON 的 elementBasis 为 three-pillars-estimate 或 birthInfo.unknownTime 为 true，必须说明这是年/月/日三柱估算；暂排时柱不得作为五行分布、补偏观察、缺项或时柱主题的确定依据。',
        '岁运结构线的内部数值只用于同一大运内绘图，表示十神主题与合冲刑害破等关系的关联密度，不是吉凶、概率、财富、事业、关系或健康分数。',
        '禁止根据五行、天干地支、十神或岁运推断疾病、器官、寿命、生育、用药或治疗；健康问题只给睡眠、运动、压力、体检和就医的一般提醒。',
        '若分成“本地经典依据/盘面推导/现实提醒”，本地经典依据段只写资料卡原则、短摘和来源状态；把“此盘如何套用该原则”放到盘面推导段。',
        '语气温和清楚，不要恐吓，不要做医疗、法律、投资、婚恋去留等确定性决策建议。',
        '涉及金钱与投资时，只能写成预算、现金流、风险承受力和专业意见的自检提醒；禁止给出买卖、加仓、减仓、扩大投资等操作指令。',
        '涉及关系时，只能讨论沟通模式与边界感；禁止建议分手、结婚、离婚等重大决定。',
        '输出 Markdown，优先使用【标题】分段，每段给出可复核依据和可执行提醒。',
      ].join('\n'),
    },
    {
      role: 'user',
      content: [
        `用户当前问题：\n${prompt}`,
        `最近对话：\n${recentMessages || '无'}`,
        `八字 JSON：\n${JSON.stringify(compactBaziChart(chart))}`,
        `本地子平经典依据与结构化解读：\n${localReading}`,
      ].join('\n\n---\n\n'),
    },
  ];
}

function getBaziAiTimeoutMs(provider?: AiProviderChoice) {
  const parsed = Number(process.env.AI_PROVIDER_TIMEOUT_MS);
  const selectedProvider = provider ?? normalizeAiProviderChoice(process.env.AI_PROVIDER);
  const isCodex = isCodexProvider(selectedProvider);
  if (Number.isFinite(parsed) && parsed > 0) return Math.min(parsed, isCodex ? 240_000 : 30_000);
  if (isCodex) return 120_000;
  return 12_000;
}

export async function POST(req: Request): Promise<Response> {
  try {
    const decoded = await readBoundedJson(req, 64_000);
    if (!decoded.ok) return decoded.error;
    const parsed = parseBaziInterpretRequest(decoded.value);
    if ('error' in parsed) return new Response(parsed.error, { status: 400 });
    const body = decoded.value && typeof decoded.value === 'object' ? decoded.value as Record<string, unknown> : {};
    const requestedProvider = normalizeAiProviderChoice(body.provider);
    if (body.provider !== undefined && !requestedProvider) return new Response('不支持所选模型', { status: 400 });
    const provider = requestedProvider ?? getAiProviderChoice(process.env.AI_PROVIDER);

    const chart = generateBaziChart(parsed.birthInfo);
    const prompt = parsed.messages.at(-1)?.content ?? '请做八字总览';
    const messages = parsed.messages.length ? parsed.messages : [{ role: 'user' as const, content: prompt }];
    let degradedReason = 'missing-api-config';

    try {
      const guarded = await withAiRequestGuard(req, provider, () =>
        streamOpenAICompatibleChat(buildBaziAiMessages(chart, messages), {
          provider,
          signal: req.signal,
          timeoutMs: getBaziAiTimeoutMs(provider),
        }),
      );
      if ('error' in guarded) return guarded.error;
      const ai = guarded.value;
      if (ai) {
        return new Response(ai.stream, {
          headers: {
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-cache, no-transform',
            'X-Accel-Buffering': 'no',
            'X-AI-Provider': ai.provider,
            'X-AI-Model': ai.model,
          },
        });
      }
    } catch (error) {
      if (req.signal.aborted) return new Response(null, { status: 499 });
      console.error(error);
      degradedReason = isAiProviderTimeoutError(error) ? 'provider-timeout' : 'provider-error';
    }

    return new Response(sseText(buildBaziLocalReading(chart, prompt)), {
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        'X-Accel-Buffering': 'no',
        'X-AI-Provider': 'local-fallback',
        'X-AI-Model': 'bazi-local-reading',
        'X-AI-Degraded-Reason': degradedReason,
      },
    });
  } catch {
    return new Response('bazi interpret failed', { status: 500 });
  }
}
