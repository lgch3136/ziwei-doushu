import { getAllBaziClassicSources, getBaziClassicEntries, getBaziClassicSource, searchBaziClassicPassages } from './classics';
import type { BaziChart, ElementBalance } from './types';

const CURVE_DOMAIN_LABELS = {
  overall: '总览',
  career: '事业',
  wealth: '财运',
  relationship: '感情',
  health: '身心节律',
} as const;

function topicLabel(prompt: string) {
  if (/事业|工作|职业|官|升职|创业/.test(prompt)) return '事业财气';
  if (/财|钱|收入|投资|理财/.test(prompt)) return '财富结构';
  if (/感情|婚|恋|伴侣|桃花/.test(prompt)) return '感情关系';
  if (/流年|大运|今年|明年|时间|运势/.test(prompt)) return '大运流年';
  if (/性格|脾气|人格|天赋|优势/.test(prompt)) return '性情结构';
  return '八字总览';
}

function elementLine(item: ElementBalance) {
  const tone = item.tone === 'strong' ? '偏显' : item.tone === 'weak' ? '偏弱' : '中和';
  return `${item.name}${item.percent}%（${tone}）`;
}

function elementBasisText(chart: BaziChart) {
  return chart.elementBasis === 'three-pillars-estimate'
    ? '五行百分比为年、月、日三柱估算，暂排时柱未纳入评分。'
    : '五行百分比按年、月、日、时四柱综合评分。';
}

function pillarText(chart: BaziChart) {
  return chart.pillars
    .map(pillar => `${pillar.ganZhi}${pillar.isApproximate ? '（时刻边界待确认）' : ''}`)
    .join('、');
}

function pillarDetailText(chart: BaziChart) {
  return chart.pillars
    .map((pillar) => {
      const hidden = pillar.hiddenStemProfiles
        .map(item => `${item.qi}${item.stem}为${item.tenGod}`)
        .join('、') || '—';
      return `${pillar.label}${pillar.ganZhi}${pillar.isApproximate ? '（时刻边界待确认）' : ''}：天干${pillar.stem}为${pillar.tenGodStem}，地支${pillar.branch}主气为${pillar.tenGodBranch}，藏干${hidden}，地势${pillar.lifeStage}`;
    })
    .join('；');
}

function strongestWeakest(chart: BaziChart) {
  const sorted = [...chart.elements].sort((a, b) => b.percent - a.percent);
  return {
    strongest: sorted[0],
    weakest: sorted[sorted.length - 1],
  };
}

function classicsText(chart: BaziChart, prompt: string) {
  const principles = getBaziClassicEntries(prompt, chart)
    .map(entry => `- 本地${entry.textType}《${entry.source}》${entry.topic}：${entry.principle}（非古籍原句；核对入口：${entry.sourceUrl}）用法：${entry.usage} 边界：${entry.boundary}`)
    .join('\n');
  const passages = searchBaziClassicPassages(prompt, chart, 4)
    .map((passage) => {
      const source = getBaziClassicSource(passage.source);
      const sourceStatus = source
        ? `资料卡状态：${source.edition}；${source.accessStatus}；${source.reliability}。`
        : '资料卡状态：来源台账待补。';
      const evidence = passage.textType === '原文短摘'
        ? `原文短摘“${passage.excerpt}”`
        : `编校摘要：${passage.excerpt}`;
      return `- 资料卡《${passage.source}》${passage.section}「${passage.title}」：${sourceStatus} ${evidence} 释义：${passage.note} 盘面用法：${passage.chartUse} 边界：${passage.boundary}`;
    })
    .join('\n');
  const sources = getAllBaziClassicSources()
    .map(source => `- 来源《${source.source}》：${source.edition}；外部状态：${source.accessStatus}；本地状态：${source.localStatus}；可信度：${source.reliability}。${source.note}`)
    .join('\n');
  return [principles, passages, sources].filter(Boolean).join('\n');
}

export function compactBaziChart(chart: BaziChart) {
  return {
    birthInfo: {
      gender: chart.birthInfo.gender,
      unknownTime: chart.birthInfo.unknownTime,
      targetYear: chart.birthInfo.targetYear,
      targetMonth: chart.birthInfo.targetMonth,
      targetDay: chart.birthInfo.targetDay,
      targetHour: chart.birthInfo.targetHour,
      targetMinute: chart.birthInfo.targetMinute,
    },
    dayMaster: chart.dayMaster,
    structureEvidence: chart.structureEvidence,
    methodology: chart.methodology,
    usefulElements: chart.usefulElements,
    dominantElement: chart.dominantElement,
    missingElements: chart.missingElements,
    elementBasis: chart.elementBasis,
    uncertaintyNotes: chart.uncertaintyNotes,
    pillars: chart.pillars.map(pillar => ({
      label: pillar.label,
      ganZhi: pillar.ganZhi,
      stem: pillar.stem,
      branch: pillar.branch,
      tenGodStem: pillar.tenGodStem,
      tenGodBranch: pillar.tenGodBranch,
      tenGodBranches: pillar.tenGodBranches,
      hiddenStems: pillar.hiddenStems,
      hiddenStemProfiles: pillar.hiddenStemProfiles,
      naYin: pillar.naYin,
      lifeStage: pillar.lifeStage,
      xunKong: pillar.xunKong,
      isApproximate: pillar.isApproximate,
    })),
    elements: chart.elements,
    luck: {
      direction: chart.luck.direction,
      startAgeText: chart.luck.startAgeText,
      currentYear: chart.luck.currentYear,
      currentMonth: chart.luck.currentMonth,
      currentDay: chart.luck.currentDay,
      currentHour: chart.luck.currentHour,
      currentMinute: chart.luck.currentMinute,
      observationNote: chart.luck.observationNote,
      currentDaYun: chart.luck.currentDaYun,
      currentAnnual: chart.luck.currentAnnual,
      currentLiuYue: chart.luck.currentLiuYue,
      currentLiuRi: chart.luck.currentLiuRi,
      currentLiuShi: chart.luck.currentLiuShi,
      annualFortunes: chart.luck.annualFortunes,
      monthlyFortunes: chart.luck.monthlyFortunes,
      auxiliaryPillars: chart.luck.auxiliaryPillars,
      currentDaYunNote: chart.luck.currentDaYunNote,
      annualNotes: chart.luck.annualNotes,
      relations: chart.luck.relations,
      luckCurve: chart.luck.luckCurve.map(({ domain, year, age, ganZhi, tenGod, note, drivers }) => ({
        domain, year, age, ganZhi, tenGod, note, drivers,
      })),
      luckCurves: Object.fromEntries(Object.entries(chart.luck.luckCurves).map(([domain, points]) => [
        domain,
        points.map(({ domain: pointDomain, year, age, ganZhi, tenGod, note, drivers }) => ({
          domain: pointDomain,
          year,
          age,
          ganZhi,
          tenGod,
          note,
          drivers,
        })),
      ])),
    },
    healthReference: chart.healthReference,
    classicSources: getAllBaziClassicSources().map(source => ({
      source: source.source,
      canonicalTitle: source.canonicalTitle,
      edition: source.edition,
      accessStatus: source.accessStatus,
      localStatus: source.localStatus,
      reliability: source.reliability,
      note: source.note,
      sourceUrl: source.sourceUrl,
    })),
    classicPassages: searchBaziClassicPassages('八字总览 大运 流年 月令 十神 五行', chart, 6),
    taiYuan: chart.taiYuan,
    mingGong: chart.mingGong,
    shenGong: chart.shenGong,
  };
}

export function buildBaziLocalReading(
  chart: BaziChart,
  prompt = '八字总览',
  options: { redactBirth?: boolean } = {},
) {
  const topic = topicLabel(prompt);
  const { strongest, weakest } = strongestWeakest(chart);
  const pillars = pillarText(chart);
  const day = chart.dayMaster;
  const balanceHints = chart.usefulElements.join('、');
  const currentDaYun = chart.luck.currentDaYun;
  const auxiliaryPillars = chart.luck.auxiliaryPillars
    .map((pillar) => {
      const hidden = pillar.hiddenStemProfiles.map(item => `${item.qi}${item.stem}/${item.tenGod}`).join('、') || '—';
      return `${pillar.label}${pillar.ganZhi}（${pillar.subLabel}，天干${pillar.stem}为${pillar.tenGodStem}，地支${pillar.branch}主气为${pillar.tenGodBranch}，藏干${hidden}）`;
    })
    .join('；');
  const currentAnnualNote = chart.luck.annualNotes.find(note => note.label.startsWith(String(chart.luck.currentYear)));
  const annualNotePreview = [
    currentAnnualNote,
    ...chart.luck.annualNotes.filter(note => note !== currentAnnualNote),
  ].filter((note): note is NonNullable<typeof note> => Boolean(note)).slice(0, 3);
  const annuals = chart.luck.annualFortunes
    .filter(item => item.year >= chart.luck.currentYear)
    .slice(0, 5)
    .map(item => `${item.year}年${item.ganZhi}（${item.age}岁，天干${item.tenGodStem}，地支主气${item.tenGodBranch}）`)
    .join('；');
  const relationText = chart.luck.relations.length
    ? chart.luck.relations.map(relation => `${relation.type}${relation.pattern}：${relation.participants.join('、')}。${relation.note}`).join('；')
    : '当前所选原局与岁运未检出明显合冲刑害。';
  const curveText = chart.luck.luckCurve.length
    ? chart.luck.luckCurve.map(point => `${point.year}年${point.ganZhi}（${point.tenGod}；${point.drivers.slice(0, 2).join('、')}）`).join('；')
    : '当前岁运资料不足，暂不生成曲线。';
  const domainCurveText = Object.entries(chart.luck.luckCurves)
    .map(([domain, points]) => `${CURVE_DOMAIN_LABELS[domain as keyof typeof CURVE_DOMAIN_LABELS]}：${points.slice(0, 3).map(point => `${point.year}${point.tenGod}`).join('、')}`)
    .join('；');
  const healthFocus = chart.healthReference.focus
    .map(item => `${item.element}${item.percent}%：${item.note}`)
    .join('；');
  const timingNotes = [
    chart.luck.currentDaYunNote
      ? `当前大运提示：${chart.luck.currentDaYunNote.ganZhi}为${chart.luck.currentDaYunNote.tenGod}，${chart.luck.currentDaYunNote.theme}${chart.luck.currentDaYunNote.elementTone}观察点：${chart.luck.currentDaYunNote.opportunity}边界：${chart.luck.currentDaYunNote.caution}`
      : '',
    ...annualNotePreview.map(note =>
      `${note.label}提示：${note.ganZhi}为${note.tenGod}，${note.theme}${note.elementTone}观察点：${note.opportunity}边界：${note.caution}`,
    ),
  ].filter(Boolean).join('\n');
  const birthLine = options.redactBirth
    ? '出生日期与地点已在外发上下文中隐去。'
    : `${chart.solarText}，${chart.lunarText}。`;
  const luckStartLine = options.redactBirth
    ? `起运：${chart.luck.startAgeText}，${chart.luck.direction}。`
    : `起运：${chart.luck.startAgeText}，约 ${chart.luck.startSolar} 起运，${chart.luck.direction}。`;

  return `**【${topic}】**
此盘四柱为：${pillars}。日主为${day.stem}${day.element}，${day.yinYang}${day.element}之性，先看月令、五行气势与十神结构，再谈具体主题。

**【盘面骨架】**
${birthLine}${chart.summary}
胎元${chart.taiYuan}，命宫${chart.mingGong}，身宫${chart.shenGong}。${chart.uncertaintyNotes.join(' ')}

**【月令与根气证据】**
月令${chart.structureEvidence.monthCommand.branch}，属${chart.structureEvidence.monthCommand.season}，本气${chart.structureEvidence.monthCommand.mainStem}对日主为${chart.structureEvidence.monthCommand.mainTenGod}。同气藏干：${chart.structureEvidence.sameQiRoots.length ? chart.structureEvidence.sameQiRoots.map(item => `${item.pillar}${item.branch}藏${item.stems.join('、')}${item.exactStem ? '（见日干同字）' : ''}`).join('；') : '未见'}。同类透干：${chart.structureEvidence.peerStems.join('、') || '未见'}；生扶透干：${chart.structureEvidence.resourceStems.join('、') || '未见'}。
边界：${chart.structureEvidence.note}

**【五行气势】**
${elementBasisText(chart)}
${chart.elements.map(elementLine).join('；')}。
	当前${strongest.name}气较显，${weakest.name}气较弱；${balanceHints}只作为五行补偏观察，不等于喜用神判定，也不等于简单“缺什么补什么”。

**【十神与藏干】**
${pillarDetailText(chart)}。

**【岁运日时】**
${luckStartLine}${currentDaYun ? `当前大运：${currentDaYun.ganZhi}（${currentDaYun.startDate}起至${currentDaYun.endDateExclusive}前，${currentDaYun.ageRange}，天干${currentDaYun.tenGodStem}）。` : chart.luck.direction === '待确认' ? '出生时刻跨节界，当前不输出唯一大运。' : '当前日期未落入已列出的大运段。'}
辅助柱：${auxiliaryPillars || '暂无辅助柱数据'}。
当前大运相关流年：${annuals || '暂无近年流年数据'}。交运年份可能前后跨两运，以具体观察日期为准。
	合冲刑害：${relationText}
		岁运结构线：${curveText}
		分项结构：${domainCurveText}
	${timingNotes}
	${chart.luck.observationNote ?? ''}

	**【${chart.healthReference.title}】**
	${chart.healthReference.summary}
	${healthFocus}
	边界：${chart.healthReference.safetyNote}

		**【经典依据】**
${classicsText(chart, prompt)}

**【排盘口径】**
${chart.methodology.pillarBoundary}${chart.methodology.dayBoundary}${chart.methodology.timeBasis}${chart.methodology.luckStart}
已计算：${chart.methodology.calculated.join('、')}。未自动判定：${chart.methodology.notCalculated.join('、')}。

**【实际建议】**
这份解读适合用来复盘性格惯性、职业节奏、关系沟通与阶段选择。涉及医疗、法律、投资、婚恋去留等重大决定，请以现实信息和专业意见为准，本内容不构成医疗、法律、投资或重大人生决策建议。`;
}
