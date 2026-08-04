import { generateBaziChart } from '@/lib/bazi/algorithm';
import type { BaziChart, BaziPillar, BaziSimilarCase, ElementName } from '@/lib/bazi/types';
import {
  FAMOUS_REFERENCES,
  famousReferenceToBirthInfo,
  type FamousReference,
} from './famous';

const referenceChartCache = new Map<string, BaziChart>();
const EXACT_TIME_PRECISIONS = new Set(['minute', 'hour']);
const TIME_BOUNDARY_MARGIN_MINUTES = 10;

interface SimilarityOptions {
  limit?: number;
  references?: FamousReference[];
  mode?: BaziSimilarityMode;
}

export type BaziSimilarityMode = 'overall' | 'day-master' | 'day-pillar' | 'month-branch';

export interface BaziSimilarityCoverage {
  total: number;
  fourPillars: number;
  threePillars: number;
}

function referenceChart(reference: FamousReference) {
  const key = `${reference.id}@${reference.revision}`;
  const cached = referenceChartCache.get(key);
  if (cached) return cached;
  const chart = generateBaziChart(famousReferenceToBirthInfo(reference));
  referenceChartCache.set(key, chart);
  return chart;
}

function minutesFromTimeBoundary(chart: BaziChart) {
  const hour = chart.birthInfo.localMeanSolarHour ?? chart.birthInfo.clockHour;
  const minute = chart.birthInfo.localMeanSolarMinute ?? chart.birthInfo.clockMinute;
  if (hour === undefined || minute === undefined) return undefined;
  const total = hour * 60 + minute;
  const boundaries = Array.from({ length: 12 }, (_, index) => 60 + index * 120);
  return Math.min(...boundaries.map(boundary => {
    const direct = Math.abs(total - boundary);
    return Math.min(direct, 1440 - direct);
  }));
}

function boundarySensitiveTime(chart: BaziChart) {
  const distance = minutesFromTimeBoundary(chart);
  return distance !== undefined && distance <= TIME_BOUNDARY_MARGIN_MINUTES;
}

function comparableTime(chart: BaziChart) {
  if (chart.birthInfo.unknownTime) return false;
  const precision = chart.birthInfo.sourceTimePrecision;
  const exactEnough = precision === undefined || EXACT_TIME_PRECISIONS.has(precision);
  return exactEnough && !boundarySensitiveTime(chart);
}

function addElement(vector: Record<ElementName, number>, element: ElementName, value: number) {
  vector[element] += value;
}

function elementVector(chart: BaziChart, pillarCount: number) {
  const vector: Record<ElementName, number> = { 木: 0, 火: 0, 土: 0, 金: 0, 水: 0 };
  chart.pillars.slice(0, pillarCount).forEach(pillar => {
    addElement(vector, pillar.stemElement, 1);
    if (pillar.hiddenStemProfiles.length) {
      pillar.hiddenStemProfiles.forEach(item => addElement(vector, item.element, item.weight / 100));
    } else {
      addElement(vector, pillar.branchElement, 1);
    }
  });
  const total = Object.values(vector).reduce((sum, value) => sum + value, 0) || 1;
  return Object.fromEntries(
    Object.entries(vector).map(([element, value]) => [element, value / total]),
  ) as Record<ElementName, number>;
}

function elementSimilarity(target: BaziChart, candidate: BaziChart, pillarCount: number) {
  const targetVector = elementVector(target, pillarCount);
  const candidateVector = elementVector(candidate, pillarCount);
  const distance = (Object.keys(targetVector) as ElementName[])
    .reduce((sum, element) => sum + Math.abs(targetVector[element] - candidateVector[element]), 0);
  return Math.max(0, 1 - distance / 2);
}

function pillarScore(target: BaziPillar, candidate: BaziPillar, kind: BaziPillar['key']) {
  if (kind === 'year') {
    if (target.ganZhi === candidate.ganZhi) return 8;
    return (target.branch === candidate.branch ? 4 : 0) + (target.stem === candidate.stem ? 2 : 0);
  }
  if (kind === 'month') {
    if (target.ganZhi === candidate.ganZhi) return 18;
    return (target.branch === candidate.branch ? 12 : 0) + (target.stem === candidate.stem ? 4 : 0);
  }
  if (kind === 'day') {
    if (target.ganZhi === candidate.ganZhi) return 28;
    return (target.stem === candidate.stem ? 14 : 0)
      + (target.branch === candidate.branch ? 8 : 0)
      + (target.stemElement === candidate.stemElement ? 4 : 0);
  }
  if (target.ganZhi === candidate.ganZhi) return 10;
  return (target.stem === candidate.stem ? 4 : 0) + (target.branch === candidate.branch ? 3 : 0);
}

function tenGodSimilarity(target: BaziChart, candidate: BaziChart, pillarCount: number) {
  const targetPillars = target.pillars.slice(0, pillarCount);
  const candidatePillars = candidate.pillars.slice(0, pillarCount);
  let matches = 0;
  let total = 0;
  targetPillars.forEach((pillar, index) => {
    const other = candidatePillars[index];
    if (!other) return;
    // 日干的十神恒为“日主”，不应作为所有命盘都能得到的虚假相似项。
    if (pillar.key !== 'day') {
      total += 1;
      if (pillar.tenGodStem === other.tenGodStem) matches += 1;
    }
    total += 1;
    if (pillar.tenGodBranch === other.tenGodBranch) matches += 1;
  });
  return total ? matches / total : 0;
}

function buildDifferences(
  target: BaziChart,
  candidate: BaziChart,
  pillarCount: number,
  elementFit: number,
) {
  const differences = target.pillars
    .slice(0, pillarCount)
    .map((pillar, index) => {
      const other = candidate.pillars[index];
      return other && pillar.ganZhi !== other.ganZhi
        ? `${pillar.label}：${pillar.ganZhi} / ${other.ganZhi}`
        : null;
    })
    .filter((item): item is string => Boolean(item));
  if (target.structureEvidence.monthCommand.mainTenGod !== candidate.structureEvidence.monthCommand.mainTenGod) {
    differences.push(
      `月令本气：${target.structureEvidence.monthCommand.mainTenGod} / ${candidate.structureEvidence.monthCommand.mainTenGod}`,
    );
  }
  if (elementFit < 0.5) differences.push('五行分布差异较明显');
  return differences.length ? differences.slice(0, 3) : ['主要结构项未见明显差异'];
}

function buildReasons(
  target: BaziChart,
  candidate: BaziChart,
  pillarCount: number,
  elementFit: number,
  tenGodFit: number,
) {
  const reasons: string[] = [];
  const targetMonth = target.pillars[1];
  const candidateMonth = candidate.pillars[1];
  const targetDay = target.pillars[2];
  const candidateDay = candidate.pillars[2];
  if (targetDay.ganZhi === candidateDay.ganZhi) reasons.push(`同为${targetDay.ganZhi}日柱`);
  else if (targetDay.stem === candidateDay.stem) reasons.push(`同为${targetDay.stem}日主`);
  else if (targetDay.stemElement === candidateDay.stemElement) reasons.push(`日主同属${targetDay.stemElement}`);
  if (targetMonth.branch === candidateMonth.branch) reasons.push(`月令同为${targetMonth.branch}月`);
  if (target.structureEvidence.monthCommand.mainTenGod === candidate.structureEvidence.monthCommand.mainTenGod) {
    reasons.push(`月令本气同为${target.structureEvidence.monthCommand.mainTenGod}`);
  }
  if (elementFit >= 0.65) reasons.push(`${pillarCount === 4 ? '四柱' : '三柱'}五行分布接近`);
  if (tenGodFit >= 0.5) reasons.push('十神落位有相近处');
  if (pillarCount === 4 && target.pillars[3].ganZhi === candidate.pillars[3].ganZhi) {
    reasons.push(`同为${target.pillars[3].ganZhi}时柱`);
  }
  if (reasons.length === 0) reasons.push('五行与十神结构可作对照');
  return reasons.slice(0, 3);
}

function scoreReference(target: BaziChart, reference: FamousReference): BaziSimilarCase {
  const candidate = referenceChart(reference);
  const useTime = comparableTime(target) && comparableTime(candidate);
  const pillarCount = useTime ? 4 : 3;
  const keys: BaziPillar['key'][] = useTime
    ? ['year', 'month', 'day', 'time']
    : ['year', 'month', 'day'];
  const pillarTotal = keys.reduce((sum, key, index) => (
    sum + pillarScore(target.pillars[index], candidate.pillars[index], key)
  ), 0);
  const elementFit = elementSimilarity(target, candidate, pillarCount);
  const tenGodFit = tenGodSimilarity(target, candidate, pillarCount);
  const monthCommandFit = target.structureEvidence.monthCommand.mainTenGod
    === candidate.structureEvidence.monthCommand.mainTenGod ? 8 : 0;
  const raw = pillarTotal + elementFit * 18 + tenGodFit * 10 + monthCommandFit;
  const maximum = useTime ? 100 : 90;
  const score = Math.max(0, Math.min(100, Math.round(raw / maximum * 100)));
  return {
    referenceId: reference.id,
    referenceRevision: reference.revision,
    score,
    level: score >= 70 ? 'high' : score >= 50 ? 'moderate' : 'limited',
    scope: useTime ? 'four-pillars' : 'three-pillars',
    breakdown: {
      pillarFit: Math.round(pillarTotal / (useTime ? 64 : 54) * 100),
      elementFit: Math.round(elementFit * 100),
      tenGodFit: Math.round(tenGodFit * 100),
      monthCommandMatch: monthCommandFit > 0,
    },
    candidatePillars: candidate.pillars.slice(0, pillarCount).map(pillar => ({
      key: pillar.key,
      label: pillar.label,
      ganZhi: pillar.ganZhi,
      tenGodStem: pillar.tenGodStem,
      tenGodBranch: pillar.tenGodBranch,
    })),
    reasons: buildReasons(target, candidate, pillarCount, elementFit, tenGodFit),
    differences: buildDifferences(target, candidate, pillarCount, elementFit),
    warning: useTime
      ? undefined
      : boundarySensitiveTime(target) || boundarySensitiveTime(candidate)
        ? '记录时刻接近时辰交界，出生地坐标或时间口径的小差异可能改变时柱；本次不把时柱计入。'
        : reference.birth.precision === 'unknown'
        ? '名人时辰未知，本次仅作日期级三柱暂比；日界与节气边界仍需谨慎。'
        : reference.birth.precision === 'rounded' || reference.birth.precision === 'range' || reference.birth.precision === 'shichen'
          ? '名人出生时刻为约时或范围，本次不把时柱计入相似度。'
          : target.birthInfo.unknownTime
            ? '当前命例时辰未知，本次仅作日期级三柱暂比；不据此判断时柱与运限。'
            : '时刻精度不足，本次只比较年、月、日三柱。',
  };
}

function comparableReferences(target: BaziChart, references: FamousReference[]) {
  return references
    .filter(reference => reference.editorial.status === 'verified' || reference.editorial.status === 'date-only')
    .filter(reference => reference.id !== target.birthInfo.referenceId);
}

function matchesMode(target: BaziChart, reference: FamousReference, mode: BaziSimilarityMode) {
  if (mode === 'overall') return true;
  const candidate = referenceChart(reference);
  if (mode === 'day-master') return target.pillars[2].stem === candidate.pillars[2].stem;
  if (mode === 'day-pillar') return target.pillars[2].ganZhi === candidate.pillars[2].ganZhi;
  return target.pillars[1].branch === candidate.pillars[1].branch;
}

export function getBaziSimilarityCoverage(
  target: BaziChart,
  references: FamousReference[] = FAMOUS_REFERENCES,
): BaziSimilarityCoverage {
  const candidates = comparableReferences(target, references);
  const fourPillars = candidates.filter(reference => (
    comparableTime(target) && comparableTime(referenceChart(reference))
  )).length;
  return {
    total: candidates.length,
    fourPillars,
    threePillars: candidates.length - fourPillars,
  };
}

export function findSimilarBaziReferences(
  target: BaziChart,
  options: SimilarityOptions = {},
): BaziSimilarCase[] {
  const mode = options.mode ?? 'overall';
  const references = comparableReferences(target, options.references ?? FAMOUS_REFERENCES)
    .filter(reference => matchesMode(target, reference, mode));
  return references
    .map(reference => scoreReference(target, reference))
    .sort((a, b) => b.score - a.score || a.referenceId.localeCompare(b.referenceId))
    .slice(0, options.limit ?? 3);
}
