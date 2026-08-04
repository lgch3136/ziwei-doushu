import { searchClassics } from '@/lib/classics';
import { detectPatterns } from '@/lib/ziwei/patterns';
import { BRANCHES } from '@/lib/ziwei/constants';
import type { Palace, ZiweiChart } from '@/lib/ziwei/types';

const TOPIC_PALACE: Record<string, string> = {
  love: '夫妻宫',
  career: '官禄宫',
  wealth: '财帛宫',
  health: '疾厄宫',
  personality: '命宫',
  overview: '命宫',
};

const TOPIC_LABEL: Record<string, string> = {
  love: '感情婚姻',
  career: '事业方向',
  wealth: '财运结构',
  health: '健康提示',
  personality: '性格气质',
  overview: '命格总览',
};

function majorStars(palace?: Palace) {
  if (!palace) return '未见宫位';
  const names = palace.stars.filter(s => s.type === 'major').map(s => `${s.name}${s.siHua ? `化${s.siHua}` : ''}`);
  if (names.length) return names.join('、');
  if (palace.borrowedStars?.length) return `空宫，借${palace.borrowedFromName ?? '对宫'}${palace.borrowedStars.join('、')}`;
  return '空宫，需借对宫论';
}

function palaceByName(chart: ZiweiChart, name: string) {
  const normalized = name.replace(/宫$/, '');
  const alias = normalized === '交友' ? '仆役' : normalized === '仆役' ? '交友' : normalized;
  return chart.palaces.find(p => {
    const palaceName = p.name.replace(/宫$/, '');
    return palaceName === normalized || palaceName === alias;
  });
}

function detectTopic(prompt: string) {
  if (/夫妻|感情|婚|恋|桃花/.test(prompt)) return 'love';
  if (/官禄|事业|工作|创业|换工作|升职/.test(prompt)) return 'career';
  if (/财|收入|钱|投资|理财/.test(prompt)) return 'wealth';
  if (/疾厄|健康|病|养生/.test(prompt)) return 'health';
  if (/性格|人格|脾气|人际/.test(prompt)) return 'personality';
  return 'overview';
}

function findRequestedPalace(prompt: string, chart: ZiweiChart) {
  const match = prompt.match(/【([^】]+)】/);
  if (!match) return null;
  return palaceByName(chart, match[1]) ?? null;
}

function classicLine(stars: string[]) {
  for (const star of stars) {
    const hit = searchClassics(star, 1)[0];
    if (hit) return formatClassicHit(hit);
  }
  const fallback = searchClassics('紫微', 1)[0];
  return fallback ? formatClassicHit(fallback) : '本地资料库未检到对应条目。';
}

function formatClassicHit(hit: ReturnType<typeof searchClassics>[number]) {
  const excerpt = `${hit.text.slice(0, 72)}${hit.text.length > 72 ? '…' : ''}`;
  const source = `[核对篇目](${hit.sourceUrl})`;
  if (hit.textType === '原文短摘') {
    return `原文短摘 · 《${hit.bookTitle}》${hit.chapterTitle}：${excerpt}（${source}）`;
  }
  return `本地编校摘要 · 《${hit.bookTitle}》${hit.chapterTitle}：${excerpt}（非古籍原句；${source}）`;
}

function sanFangText(chart: ZiweiChart, palace: Palace) {
  const branches = [palace.branch, (palace.branch + 4) % 12, (palace.branch + 8) % 12, (palace.branch + 6) % 12];
  return chart.palaces
    .filter(p => branches.includes(p.branch))
    .map(p => `${p.name}${BRANCHES[p.branch]}：${majorStars(p)}`)
    .join('；');
}

export function buildLocalReading(chart: ZiweiChart, prompt: string) {
  const explicitPalace = findRequestedPalace(prompt, chart);
  const topic = detectTopic(prompt);
  const targetPalace = explicitPalace ?? palaceByName(chart, TOPIC_PALACE[topic]) ?? palaceByName(chart, '命宫') ?? chart.palaces[0];
  const patterns = detectPatterns(chart);
  const currentDx = chart.daXians[chart.currentDaXianIndex];
  const starNames = targetPalace.stars.filter(s => s.type === 'major').map(s => s.name);
  const patternText = patterns.length
    ? patterns.slice(0, 3).map(p => `${p.name}（${p.description.slice(0, 42)}…）`).join('；')
    : '当前未列出组合索引，宜回到命宫、三方四正和四化逐项核对。';

  const timeBoundary = chart.birthInfo.unknownTime
    ? '时辰不详，本盘按暂排时辰生成；命宫、身宫及依赖时辰的判断只作线索，确认时辰后应重新排盘。\n\n'
    : '';

  return `${timeBoundary}**【${explicitPalace ? '宫位定性' : TOPIC_LABEL[topic]}】**
${targetPalace.name}坐${BRANCHES[targetPalace.branch]}，主星为${majorStars(targetPalace)}。这一步先看宫位主轴，再看三方四正与四化，避免只凭单星下断语。

**【命盘骨架】**
命宫在${BRANCHES[chart.mingGongBranch]}，身宫在${BRANCHES[chart.shenGongBranch]}，五行局为${chart.wuxingJuName}。当前按虚岁为${chart.currentAge}岁${currentDx ? `，大限在${currentDx.palaceName}（${currentDx.startAge}-${currentDx.endAge}岁）` : ''}。

**【三方四正】**
${sanFangText(chart, targetPalace)}

**【组合索引与资料】**
${patternText}
${classicLine(starNames.length ? starNames : ['紫微'])}

**【实际建议】**
把${targetPalace.name}当作本题入口：吉处取其可用，忌处先做管理。若要继续追问，建议指定一个问题，例如“今年事业如何”“夫妻宫怎么修”或“这个大限要注意什么”。`;
}

export function buildHemingReading(chartA: ZiweiChart, chartB: ZiweiChart, question?: string) {
  const mingA = palaceByName(chartA, '命宫');
  const mingB = palaceByName(chartB, '命宫');
  const fuqiA = palaceByName(chartA, '夫妻宫');
  const fuqiB = palaceByName(chartB, '夫妻宫');
  const fudeA = palaceByName(chartA, '福德宫');
  const fudeB = palaceByName(chartB, '福德宫');

  const timeBoundary = chartA.birthInfo.unknownTime || chartB.birthInfo.unknownTime
    ? '至少一方时辰不详，当前合盘包含暂排宫位；涉及命宫、夫妻宫、福德宫等时辰相关结构只作线索，确认时辰后应重新合盘。\n\n'
    : '';

  return `${timeBoundary}**【合盘总览】**
本地合盘先把命宫、夫妻宫、福德宫作为三组观察入口：命宫看自我表达，夫妻宫看关系期待，福德宫看内在节律。${question ? `本次追问重点：${question}` : ''}

**【双方命宫】**
甲方命宫：${majorStars(mingA)}。乙方命宫：${majorStars(mingB)}。若双方命宫星性一刚一柔，关系更重互补；若同为强星，则要先约定边界与决策方式。

**【夫妻宫互参】**
甲方夫妻宫：${majorStars(fuqiA)}。乙方夫妻宫：${majorStars(fuqiB)}。夫妻宫不是单看“好坏”，还要看它是否能承接对方命宫的性格。

**【福德宫耐久度】**
甲方福德宫：${majorStars(fudeA)}。乙方福德宫：${majorStars(fudeB)}。这一组只用于比较双方恢复精力与获得安定感的方式；多煞或空宫不等于关系结果，需要回到现实生活节律与沟通记录验证。

**【建议】**
合盘结果适合用来理解相处结构，不适合替代现实沟通。建议把分歧写成可执行规则：钱如何用、家务如何分、父母边界如何定、争吵后如何复盘。`;
}

export function sseText(text: string) {
  const encoder = new TextEncoder();
  const chunks = text.match(/[\s\S]{1,48}/g) ?? [''];
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify({ delta: { text: chunk } })}\n\n`));
      }
      controller.enqueue(encoder.encode('data: [DONE]\n\n'));
      controller.close();
    },
  });
}
