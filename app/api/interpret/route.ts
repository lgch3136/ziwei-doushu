import { buildLocalReading, sseText } from '@/lib/ziwei/local-reading';
import {
  isAiProviderTimeoutError,
  streamOpenAICompatibleChat,
  type AiMessage,
} from '@/lib/ai/openai-compatible';
import { getAiProviderChoice, isCodexProvider, normalizeAiProviderChoice } from '@/lib/ai/provider-options';
import { readBoundedJson, withAiRequestGuard } from '@/lib/ai/request-guard';
import { generateChart } from '@/lib/ziwei/algorithm';
import { parseZiweiBirthInfo } from '@/lib/ziwei/request';
import {
  generateDaXianTransitLayer,
  generateLiunianTransitLayer,
  generateLiuriTransitLayer,
  generateLiushiTransitLayer,
  generateLiuyueTransitLayer,
} from '@/lib/ziwei/transit';
import type { ZiweiChart, ZiweiTransitLayer, ZiweiTransitScope } from '@/lib/ziwei/types';
import { BRANCHES } from '@/lib/ziwei/constants';
import { normalizeZiweiTargetMoment } from '@/lib/ziwei/time-navigation';

type ReadingView = 'mingpan' | ZiweiTransitScope | 'hecan';

interface ReadingContextDigest {
  view: ReadingView;
  activeScope?: ZiweiTransitScope;
  label: string;
  selectedDaXianIndex?: number;
  liunianYear?: number;
  targetMonth?: number;
  targetDay?: number;
  targetHour?: number;
  targetMinute?: number;
  daxian?: ReturnType<typeof transitDigest>;
  liunian?: ReturnType<typeof transitDigest>;
  liuyue?: ReturnType<typeof transitDigest>;
  liuri?: ReturnType<typeof transitDigest>;
  liushi?: ReturnType<typeof transitDigest>;
}

const TRANSIT_SCOPES: ZiweiTransitScope[] = ['daxian', 'liunian', 'liuyue', 'liuri', 'liushi'];
const TRANSIT_LABELS: Record<ZiweiTransitScope, string> = {
  daxian: '大限',
  liunian: '流年',
  liuyue: '流月',
  liuri: '流日',
  liushi: '流时',
};

function isTransitScope(value: unknown): value is ZiweiTransitScope {
  return typeof value === 'string' && TRANSIT_SCOPES.includes(value as ZiweiTransitScope);
}

function asDatePart(value: unknown): string | number | undefined {
  return typeof value === 'string' || typeof value === 'number' ? value : undefined;
}

function sanitizeMessages(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value.slice(-6).flatMap(message => {
    if (!message || typeof message !== 'object') return [];
    const record = message as Record<string, unknown>;
    if (typeof record.content !== 'string') return [];
    const content = record.content.trim().slice(0, 1200);
    if (!content) return [];
    return [{ role: record.role === 'assistant' ? 'assistant' : 'user', content }];
  });
}

function chartDigest(chart: ZiweiChart) {
  return {
    birthInfo: {
      gender: chart.birthInfo.gender,
      unknownTime: Boolean(chart.birthInfo.unknownTime),
    },
    currentAge: chart.currentAge,
    mingGongBranch: chart.mingGongBranch,
    shenGongBranch: chart.shenGongBranch,
    wuxingJuName: chart.wuxingJuName,
    currentDaXian: chart.daXians[chart.currentDaXianIndex] ?? null,
    palaces: chart.palaces.map(p => ({
      name: p.name,
      branch: p.branch,
      stem: p.stem,
      daXianAge: p.daXianAge,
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

function transitDigest(layer: ZiweiTransitLayer) {
  return {
    scope: layer.scope,
    label: layer.label,
    targetYear: layer.targetYear,
    targetMonth: layer.targetMonth,
    targetDay: layer.targetDay,
    targetHour: layer.targetHour,
    targetMinute: layer.targetMinute,
    solarDate: layer.solarDate,
    lunarDate: layer.lunarDate,
    timeLabel: layer.timeLabel,
    startAge: layer.startAge,
    endAge: layer.endAge,
    nominalAge: layer.nominalAge,
    heavenlyStem: layer.heavenlyStem,
    earthlyBranch: layer.earthlyBranch,
    palaceBranch: layer.palaceBranch,
    siHua: layer.siHua,
    palaces: layer.palaces.map(palace => ({
      branch: palace.branch,
      name: palace.name,
      stars: palace.stars.map(star => ({
        name: star.name,
        type: star.type,
        scope: star.scope,
      })),
      jiangqian12: palace.jiangqian12,
      suiqian12: palace.suiqian12,
    })),
  };
}

function siHuaText(siHua: Record<string, string>) {
  const entries = Object.entries(siHua);
  return entries.length ? entries.map(([star, value]) => `${star}化${value}`).join('、') : '本层未返回四化';
}

function transitLayerText(
  title: string,
  layer: ReturnType<typeof transitDigest>,
  chart: ZiweiChart,
) {
  const origin = chart.palaces.find(palace => palace.branch === layer.palaceBranch);
  const flowStars = layer.palaces
    .filter(palace => palace.stars.length)
    .map(palace => `${palace.name}${BRANCHES[palace.branch]}：${palace.stars.map(star => star.name).join('、')}`)
    .slice(0, 8);
  const auxiliaryStarLabel = layer.scope === 'daxian' ? '大限运曜' : '流年动态曜';
  const auxiliaryText = layer.scope === 'daxian' || layer.scope === 'liunian'
    ? flowStars.length
      ? `${auxiliaryStarLabel}落点：${flowStars.join('；')}。`
      : `本层没有额外${auxiliaryStarLabel}，仍以宫位移动与四化为主要观察线索。`
    : '本层按宫位轮转与四化观察，不额外叠加月、日、时流曜。';
  return `**【${title}】**
${layer.label}，本层命宫在${BRANCHES[layer.palaceBranch]}，叠到本命【${origin?.name ?? '对应宫位'}】；层干支为${layer.heavenlyStem}${layer.earthlyBranch}。
四化：${siHuaText(layer.siHua)}。
${auxiliaryText}`;
}

function buildContextualLocalReading(
  chart: ZiweiChart,
  prompt: string,
  readingContext: ReadingContextDigest,
) {
  const sections = [`**【当前解读范围】**\n${readingContext.label}。以下先列本层可复核事实，再回看本命底盘。`];
  TRANSIT_SCOPES.forEach(scope => {
    const layer = readingContext[scope];
    if (layer) sections.push(transitLayerText(`${TRANSIT_LABELS[scope]}层`, layer, chart));
  });
  if (readingContext.view === 'hecan') {
    const included = TRANSIT_SCOPES.filter(scope => readingContext[scope]).map(scope => TRANSIT_LABELS[scope]);
    const heading = readingContext.activeScope === 'liunian' ? '三盘合参次序' : '多层合参次序';
    sections.push(`**【${heading}】**
先以本命盘定长期结构，再按${included.join('、')}由长至短逐层收窄；上层提供背景，下层只作目标时刻的触发线索，多层同见才提高关注度，任何一层都不等于确定事件。`);
  }
  sections.push(buildLocalReading(chart, prompt));
  return sections.join('\n\n');
}

function buildReadingContextDigest(chart: ZiweiChart, value: unknown): ReadingContextDigest {
  if (!value || typeof value !== 'object') return { view: 'mingpan', label: '本命盘' };
  const record = value as Record<string, unknown>;
  const view: ReadingView = isTransitScope(record.view)
    || record.view === 'hecan'
    ? record.view as ReadingView
    : 'mingpan';
  if (view === 'mingpan') return { view, label: '本命盘' };

  const activeScope = isTransitScope(view)
    ? view
    : isTransitScope(record.activeScope)
    ? record.activeScope
    : 'liunian';

  const requestedIndex = Number(record.selectedDaXianIndex);
  const selectedDaXianIndex = Number.isInteger(requestedIndex) && chart.daXians[requestedIndex]
    ? requestedIndex
    : chart.currentDaXianIndex;
  const selectedDaXian = chart.daXians[selectedDaXianIndex];
  const target = normalizeZiweiTargetMoment({
    year: asDatePart(record.liunianYear),
    month: asDatePart(record.targetMonth),
    day: asDatePart(record.targetDay),
    hour: asDatePart(record.targetHour),
    minute: asDatePart(record.targetMinute),
  });
  const includedScopes = view === 'hecan'
    ? TRANSIT_SCOPES.slice(0, TRANSIT_SCOPES.indexOf(activeScope) + 1)
    : [activeScope];
  const layers: Partial<Record<ZiweiTransitScope, ReturnType<typeof transitDigest>>> = {};

  includedScopes.forEach(scope => {
    let layer: ZiweiTransitLayer | undefined;
    if (scope === 'daxian' && selectedDaXian) {
      layer = generateDaXianTransitLayer(chart.birthInfo, selectedDaXian.startAge, selectedDaXian.endAge);
    } else if (scope === 'liunian') {
      const exactLiunian = view === 'hecan'
        && TRANSIT_SCOPES.indexOf(activeScope) > TRANSIT_SCOPES.indexOf('liunian');
      layer = generateLiunianTransitLayer(chart.birthInfo, exactLiunian ? target : target.year);
    } else if (scope === 'liuyue') {
      layer = generateLiuyueTransitLayer(chart.birthInfo, target);
    } else if (scope === 'liuri') {
      layer = generateLiuriTransitLayer(chart.birthInfo, target);
    } else if (scope === 'liushi') {
      layer = generateLiushiTransitLayer(chart.birthInfo, target);
    }
    if (layer) layers[scope] = transitDigest(layer);
  });

  const activeLayer = layers[activeScope];
  const label = view === 'hecan'
    ? `${layers.daxian?.label ?? '所选大限'} · ${activeLayer?.label ?? TRANSIT_LABELS[activeScope]}合参`
    : activeLayer?.label ?? TRANSIT_LABELS[activeScope];

  return {
    view,
    activeScope,
    label,
    selectedDaXianIndex,
    liunianYear: target.year,
    targetMonth: target.month,
    targetDay: target.day,
    targetHour: target.hour,
    targetMinute: target.minute,
    ...layers,
  };
}

function buildAiMessages(
  chart: ZiweiChart,
  rawMessages: { role?: string; content: string }[],
  readingContext: ReadingContextDigest,
): AiMessage[] {
  const prompt = rawMessages.at(-1)?.content ?? '命格总览';
  const localReading = buildLocalReading(chart, prompt);
  const recentMessages = rawMessages.slice(0, -1).slice(-6).map((message, index) =>
    `${index + 1}. ${message.role === 'assistant' ? 'assistant' : 'user'}: ${message.content}`
  ).join('\n\n');

  return [
    {
      role: 'system',
      content: [
        '你是“玄枢紫微”的紫微斗数研读助手。',
        '必须基于用户提供的命盘 JSON、资料溯源、组合索引和用户问题作答，避免泛泛模板。',
        '回答要具体指出宫位、星曜、四化、三方四正，以及当前已计算的大限、流年、流月、流日或流时触发点。',
        '命盘 methodology 是本次排盘的唯一口径说明；不得混入未计算的宫干自化、来因宫、小限或其他流派规则。',
        '组合与格局字段只是检索索引，不是富贵贫贱、吉凶或事件的证明；必须复述其成立条件和边界。',
        '资料标为“编校摘要”时，只能称摘要，禁止改写成古籍原文、名家原话或引号内引文。只有“原文短摘”才可按短摘引用，并应保留来源。',
        '“当前解读上下文”由服务端按出生信息重新生成，是本次问题的时间范围；不得擅自改答其他年份或把流年结论写成本命定论。',
        '若 birthInfo.unknownTime 为 true，必须说明命盘按暂排时辰生成，不得把命宫、身宫、时辰相关结构写成确定结论。',
        '语气古朴但清楚，不要恐吓，不要做医疗、法律、投资、婚恋去留等确定性决策建议。',
        '涉及金钱时，只能写预算、现金流、风险承受力和专业意见的自检提醒；禁止给出买卖、加仓、减仓等操作指令。',
        '涉及关系时，只能讨论沟通模式与边界感；禁止建议分手、结婚、离婚等重大决定。',
        '输出 Markdown，优先使用【标题】分段，每段给出可复核依据和可执行提醒。',
      ].join('\n'),
    },
    {
      role: 'user',
      content: [
        `用户当前问题：\n${prompt}`,
        `最近对话：\n${recentMessages || '无'}`,
        `命盘 JSON：\n${JSON.stringify(chartDigest(chart))}`,
        `当前解读上下文：\n${JSON.stringify(readingContext)}`,
        `本地资料与组合索引上下文：\n${localReading}`,
      ].join('\n\n---\n\n'),
    },
  ];
}

function getZiweiAiTimeoutMs(provider?: ReturnType<typeof normalizeAiProviderChoice>) {
  const parsed = Number(process.env.AI_PROVIDER_TIMEOUT_MS);
  const isCodex = isCodexProvider(provider);
  if (Number.isFinite(parsed) && parsed > 0) return Math.min(parsed, isCodex ? 240_000 : 30_000);
  if (isCodex) return 120_000;
  return 12_000;
}

export async function POST(req: Request): Promise<Response> {
  try {
    const decoded = await readBoundedJson(req, 64_000);
    if (!decoded.ok) return decoded.error;
    if (!decoded.value || typeof decoded.value !== 'object') return new Response('请求内容不完整', { status: 400 });
    const body = decoded.value as Record<string, unknown>;
    const parsedBirth = parseZiweiBirthInfo(body.birthInfo);
    if ('error' in parsedBirth) return new Response(parsedBirth.error, { status: 400 });
    const requestedProvider = normalizeAiProviderChoice(body.provider);
    if (body.provider !== undefined && !requestedProvider) return new Response('不支持所选模型', { status: 400 });
    const provider = requestedProvider ?? getAiProviderChoice(process.env.AI_PROVIDER);
    const chart = generateChart(parsedBirth.birthInfo);
    const readingContext = buildReadingContextDigest(chart, body.readingContext);
    const messages = sanitizeMessages(body.messages);
    const prompt = messages.at(-1)?.content ?? '命格总览';
    const safeMessages = messages.length ? messages : [{ role: 'user', content: prompt }];
    let degradedReason = 'missing-api-config';

    try {
      const guarded = await withAiRequestGuard(req, provider, () =>
        streamOpenAICompatibleChat(buildAiMessages(chart, safeMessages, readingContext), {
          provider,
          signal: req.signal,
          timeoutMs: getZiweiAiTimeoutMs(provider),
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

    const text = readingContext.view === 'mingpan'
      ? buildLocalReading(chart, prompt)
      : buildContextualLocalReading(chart, prompt, readingContext);
    return new Response(sseText(text), {
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        'X-Accel-Buffering': 'no',
        'X-AI-Provider': 'local-fallback',
        'X-AI-Model': 'local-reading',
        'X-AI-Degraded-Reason': degradedReason,
      },
    });
  } catch {
    return new Response('interpret failed', { status: 500 });
  }
}
