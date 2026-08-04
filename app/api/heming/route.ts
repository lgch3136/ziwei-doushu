import { buildHemingReading, sseText } from '@/lib/ziwei/local-reading';
import { streamOpenAICompatibleChat, type AiMessage } from '@/lib/ai/openai-compatible';
import { getAiProviderChoice, normalizeAiProviderChoice } from '@/lib/ai/provider-options';
import { readBoundedJson, withAiRequestGuard } from '@/lib/ai/request-guard';
import { generateChart } from '@/lib/ziwei/algorithm';
import { parseZiweiBirthInfo } from '@/lib/ziwei/request';
import type { ZiweiChart } from '@/lib/ziwei/types';

function compactChart(chart: ZiweiChart) {
  return {
    birthInfo: {
      gender: chart.birthInfo.gender,
      unknownTime: Boolean(chart.birthInfo.unknownTime),
    },
    currentAge: chart.currentAge,
    mingGongBranch: chart.mingGongBranch,
    shenGongBranch: chart.shenGongBranch,
    wuxingJuName: chart.wuxingJuName,
    palaces: chart.palaces.map(p => ({
      name: p.name,
      branch: p.branch,
      isMingGong: p.isMingGong,
      isShenGong: p.isShenGong,
      stars: p.stars.map(s => ({
        name: s.name,
        type: s.type,
        brightness: s.brightness,
        brightnessLabel: s.brightnessLabel,
        siHua: s.siHua,
      })),
      borrowedStars: p.borrowedStars,
      borrowedFromName: p.borrowedFromName,
      changsheng12: p.changsheng12,
      boshi12: p.boshi12,
      jiangqian12: p.jiangqian12,
      suiqian12: p.suiqian12,
    })),
    methodology: chart.methodology,
  };
}

function buildHemingAiMessages(chartA: ZiweiChart, chartB: ZiweiChart, question?: string): AiMessage[] {
  const localReading = buildHemingReading(chartA, chartB, question);
  return [
    {
      role: 'system',
      content: [
        '你是“玄枢紫微”的合盘研读助手。',
        '必须基于双方命盘 JSON、命宫/夫妻宫/福德宫/迁移宫/财帛宫等结构作合参。',
        '两张盘必须分别遵守各自 methodology；不得补写未计算的宫干自化、来因宫或婚期事件。',
        '不要只给固定模板，要指出双方差异、互补、冲突点、相处规则。',
        '任一方 birthInfo.unknownTime 为 true 时，必须说明该盘为暂排，不得把依赖时辰的宫位结构写成确定结论。',
        '只能讨论沟通模式、相处边界、价值差异和关系自检；禁止替用户下结婚、分手、离婚、合伙或断绝关系等重大决定。',
        '涉及亲密关系、家庭或合作时，用温和提醒和可执行的沟通问题替代恐吓式断语。',
        '输出 Markdown，使用【标题】分段，给出温和、具体、可执行的建议。',
      ].join('\n'),
    },
    {
      role: 'user',
      content: [
        `合盘问题：${question || '请分析两人的关系结构、互补张力、沟通边界与相处建议。'}`,
        `甲方命盘 JSON：\n${JSON.stringify(compactChart(chartA))}`,
        `乙方命盘 JSON：\n${JSON.stringify(compactChart(chartB))}`,
        `本地合盘知识上下文：\n${localReading}`,
      ].join('\n\n---\n\n'),
    },
  ];
}

export async function POST(req: Request): Promise<Response> {
  try {
    const decoded = await readBoundedJson(req, 32_000);
    if (!decoded.ok) return decoded.error;
    if (!decoded.value || typeof decoded.value !== 'object') return new Response('请求内容不完整', { status: 400 });
    const body = decoded.value as Record<string, unknown>;
    const parsedA = parseZiweiBirthInfo(body.birthInfoA);
    const parsedB = parseZiweiBirthInfo(body.birthInfoB);
    if ('error' in parsedA || 'error' in parsedB) return new Response('双方出生信息不完整', { status: 400 });
    const requestedProvider = normalizeAiProviderChoice(body.provider);
    if (body.provider !== undefined && !requestedProvider) return new Response('不支持所选模型', { status: 400 });
    const provider = requestedProvider ?? getAiProviderChoice(process.env.AI_PROVIDER);
    const question = typeof body.question === 'string' ? body.question.trim().slice(0, 1200) : undefined;
    const chartA = generateChart(parsedA.birthInfo);
    const chartB = generateChart(parsedB.birthInfo);

    try {
      const guarded = await withAiRequestGuard(req, provider, () =>
        streamOpenAICompatibleChat(buildHemingAiMessages(chartA, chartB, question), {
          provider,
          signal: req.signal,
          timeoutMs: provider === 'codex' ? 120_000 : 12_000,
        }),
      );
      if ('error' in guarded) return guarded.error;
      const ai = guarded.value;
      if (ai) {
        return new Response(ai.stream, {
          headers: {
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-cache, no-transform',
            'X-AI-Provider': ai.provider,
            'X-AI-Model': ai.model,
          },
        });
      }
    } catch (error) {
      if (req.signal.aborted) return new Response(null, { status: 499 });
      console.error(error);
    }

    const text = buildHemingReading(chartA, chartB, question);
    return new Response(sseText(text), {
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        'X-AI-Provider': 'local-fallback',
        'X-AI-Model': 'local-reading',
      },
    });
  } catch {
    return new Response('heming failed', { status: 500 });
  }
}
