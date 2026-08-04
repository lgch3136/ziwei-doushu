'use client';

import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import BaziChatPanel from '@/components/BaziChatPanel';
import ReferenceSourceCard from '@/components/ReferenceSourceCard';
import { type BirthFormState } from '@/components/BirthForm';
import {
  getAllBaziClassicEntries,
  getAllBaziClassicPassages,
  getBaziClassicEntries,
  searchBaziClassicPassages,
} from '@/lib/bazi/classics';
import { buildBaziInsightAiPrompt, getBaziInsightClassicQuery } from '@/lib/bazi/prompts';
import { buildBaziReviewNote } from '@/lib/bazi/review-note';
import { getBaziNatalChatKey } from '@/lib/bazi/chat-context';
import { DEFAULT_AI_PROVIDER_CHOICE, type AiProviderChoice } from '@/lib/ai/provider-options';
import { readStoredAiProviderChoice, writeStoredAiProviderChoice } from '@/lib/ai/provider-storage';
import { formatBirthFormTime, formToBirthInfo, formToSearchParams, searchParamsToForm } from '@/lib/ziwei/share';
import type {
  BaziAuxiliaryPillar,
  BaziChart,
  BaziInsight,
  BaziLuckCurvePoint,
  BaziLuckCurveDomain,
  BaziPillar,
  ElementBalance,
  ElementName,
} from '@/lib/bazi/types';
import type { BirthInfo } from '@/lib/ziwei/types';
import { getShanghaiDateParts, getShanghaiDateTimeParts } from '@/lib/shared/shanghai-date';
import { famousReferenceToBirthInfo, getFamousReference } from '@/lib/references';

const DEMO_FORM: BirthFormState = {
  name: '示例命例',
  year: '1990',
  month: '5',
  day: '18',
  clockHour: '10',
  clockMinute: '0',
  timePrecision: 'clock',
  unknownTime: false,
  province: '浙江',
  city: '杭州',
  longitude: 120.2,
  gender: 'male',
};

const ELEMENT_HINT: Record<string, string> = {
  木: '生长、规划、学习',
  火: '表达、热情、看见',
  土: '承载、稳定、边界',
  金: '规则、判断、效率',
  水: '流动、观察、智慧',
};

const MIN_TARGET_YEAR = 1900;
const MAX_TARGET_YEAR = 2100;
const BAZI_INSIGHT_IDS: BaziInsight['id'][] = ['temperament', 'career', 'relationship', 'timing'];
const BAZI_CURVE_TABS: { id: BaziLuckCurveDomain; label: string; helper: string }[] = [
  { id: 'overall', label: '总览', helper: '比较五行与十神主题显著度，不表示运势高低' },
  { id: 'career', label: '事业', helper: '比较官杀、印星与输出主题，不预测事业结果' },
  { id: 'wealth', label: '财务', helper: '比较财星、食伤与资源主题，不预测收益' },
  { id: 'relationship', label: '关系', helper: '比较关系星、日支与合冲牵动主题' },
  { id: 'health', label: '身心节律', helper: '只比较节律关注主题，不代表健康好坏' },
];
const BAZI_WORKBENCH_MODULES = [
  { id: 'bazi-chart', label: '四柱' },
  { id: 'bazi-dayun', label: '大运' },
  { id: 'bazi-liunian', label: '流年' },
  { id: 'bazi-liuyue', label: '流月' },
  { id: 'bazi-curve', label: '主题线' },
  { id: 'bazi-relations', label: '合冲' },
  { id: 'bazi-evidence', label: '依据' },
] as const;

type BaziDisplayPillar = BaziPillar | BaziAuxiliaryPillar;
type TenGodRole = 'beneficial' | 'balancer' | 'overload' | 'neutral' | 'uncertain';
type MobileView = 'chart' | 'reading';
type BaziWorkbenchModuleId = (typeof BAZI_WORKBENCH_MODULES)[number]['id'];

interface BaziPeriodCardProfile {
  ganZhi: string;
  stem: string;
  branch: string;
  stemElement: ElementName;
  branchElement: ElementName;
  tenGodStem: string;
  tenGodBranch: string;
  xunKong?: string;
}

function defaultTargetYear() {
  return getShanghaiDateParts().year;
}

function defaultTargetMonth() {
  return getShanghaiDateParts().month;
}

function defaultTargetDay() {
  return getShanghaiDateParts().day;
}

function defaultTargetHour() {
  return getShanghaiDateTimeParts().hour;
}

function defaultTargetMinute() {
  return getShanghaiDateTimeParts().minute;
}

function normalizeTargetHour(value: string | number | null | undefined) {
  const parsed = typeof value === 'number' ? value : parseInt(value ?? '', 10);
  return Number.isInteger(parsed) ? Math.min(23, Math.max(0, parsed)) : defaultTargetHour();
}

function normalizeTargetMinute(value: string | number | null | undefined) {
  const parsed = typeof value === 'number' ? value : parseInt(value ?? '', 10);
  return Number.isInteger(parsed) ? Math.min(59, Math.max(0, parsed)) : defaultTargetMinute();
}

function formatTargetTime(hour: number, minute: number) {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function normalizeTargetYear(value: string | number | null | undefined) {
  const parsed = typeof value === 'number' ? value : parseInt(value ?? '', 10);
  if (!Number.isInteger(parsed)) return defaultTargetYear();
  return Math.min(MAX_TARGET_YEAR, Math.max(MIN_TARGET_YEAR, parsed));
}

function normalizeTargetMonth(value: string | number | null | undefined) {
  const parsed = typeof value === 'number' ? value : parseInt(value ?? '', 10);
  if (!Number.isInteger(parsed)) return defaultTargetMonth();
  return Math.min(12, Math.max(1, parsed));
}

function normalizeTargetDay(
  value: string | number | null | undefined,
  year = defaultTargetYear(),
  month = defaultTargetMonth(),
) {
  const parsed = typeof value === 'number' ? value : parseInt(value ?? '', 10);
  const maxDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (!Number.isInteger(parsed)) return Math.min(defaultTargetDay(), maxDay);
  return Math.min(maxDay, Math.max(1, parsed));
}

function parseYmd(value: string) {
  const [year, month, day] = value.split('-').map(Number);
  return { year, month, day, key: year * 10_000 + month * 100 + day };
}

function normalizeInsightId(value: string | null | undefined): BaziInsight['id'] | undefined {
  return BAZI_INSIGHT_IDS.find(id => id === value);
}

async function requestBazi(
  info: BirthInfo,
  unknownTime?: boolean,
  targetYear?: number,
  targetMonth?: number,
  targetDay?: number,
  targetHour?: number,
  targetMinute?: number,
): Promise<BaziChart> {
  const res = await fetch('/api/bazi', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...info, unknownTime, targetYear, targetMonth, targetDay, targetHour, targetMinute }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? '八字排盘失败');
  return data;
}

async function writeClipboardText(text: string) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // Continue to the textarea fallback for browsers that gate clipboard access.
    }
  }

  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.left = '-9999px';
  textarea.style.top = '0';
  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();
  const copied = document.execCommand('copy');
  textarea.remove();

  if (!copied) throw new Error('当前浏览器不允许自动复制，请手动复制页面内容。');
}

function ElementBar({ item }: { item: ElementBalance }) {
  return (
    <div className="bazi-element-row">
      <div>
        <strong>{item.name}</strong>
        <span>{ELEMENT_HINT[item.name]}</span>
      </div>
      <div className="bazi-element-meter" aria-label={`${item.name} ${item.percent}%`}>
        <i style={{ width: `${Math.max(6, item.percent)}%` }} data-tone={item.tone} />
      </div>
      <em>{item.percent}%</em>
    </div>
  );
}

function ElementBasisNote({ chart }: { chart: BaziChart }) {
  const estimated = chart.elementBasis === 'three-pillars-estimate';
  return (
    <p className="bazi-element-basis" data-estimated={estimated}>
      {estimated
        ? '三柱估算：时辰不详时，五行百分比只按年、月、日计算；暂排时柱不参与评分。'
        : '四柱综合：五行百分比已纳入年、月、日、时四柱。'}
    </p>
  );
}

function BaziSimilarCases({ chart, form }: { chart: BaziChart; form: BirthFormState }) {
  const matches = (chart.similarCases ?? [])
    .map(match => ({ match, reference: getFamousReference(match.referenceId, match.referenceRevision) }))
    .filter(item => item.reference);
  if (!matches.length) return null;
  const searchParams = formToSearchParams(form);
  searchParams.set('match', 'overall');
  const searchHref = `/references?${searchParams.toString()}`;
  const hasCloseMatch = matches.some(({ match }) => match.level !== 'limited');
  const levelLabel = { high: '结构较近', moderate: '可作对照', limited: '接近有限' } as const;

  return (
    <section className="bazi-similar-cases" aria-labelledby="bazi-similar-cases-title">
      <div className="bazi-similar-head">
        <div>
          <span>命例参照</span>
          <strong id="bazi-similar-cases-title">命例结构对照</strong>
        </div>
        <Link href={searchHref}>用当前生辰检索</Link>
      </div>
      <p className="bazi-similar-intro">
        {hasCloseMatch
          ? '按柱位、月令本气、十神与五行分布排序，仅用于比较盘面结构，不代表人生经历或结果相同。'
          : '当前库中没有足够接近的命例；下面是库内最近项，只适合核对局部结构。'}
      </p>
      <div className="bazi-similar-grid">
        {matches.map(({ match, reference }) => reference && (
          <article key={`${match.referenceId}-${match.referenceRevision}`}>
            <header>
              <div>
                <strong>{reference.name}</strong>
                <span>{reference.description}</span>
              </div>
              <em>{levelLabel[match.level]} · {match.scope === 'four-pillars' ? '四柱可比' : '三柱暂比'}</em>
            </header>
            <p>{reference.birth.localDate} · {reference.birth.place.label}</p>
            <div className="bazi-similar-reasons">
              {match.reasons.map(reason => <span key={reason}>{reason}</span>)}
            </div>
            {match.warning && <small>{match.warning}</small>}
            <Link href={`/bazi?ref=${encodeURIComponent(reference.id)}&revision=${reference.revision}`}>查看对照盘</Link>
          </article>
        ))}
      </div>
    </section>
  );
}

function getStrengthLevel(percent = 0) {
  if (percent >= 25) return '占比较显';
  if (percent <= 12) return '占比较少';
  return '占比适中';
}

function getStrengthTone(percent = 0) {
  if (percent >= 25) return 'strong';
  if (percent <= 12) return 'weak';
  return 'balanced';
}

function getBaziStrengthProfile(chart: BaziChart) {
  const dayElement = chart.elements.find(item => item.name === chart.dayMaster.element);
  const strongElements = chart.elements.filter(item => item.percent >= 25).map(item => item.name);
  const weakElements = chart.elements.filter(item => item.percent <= 12).map(item => item.name);
  const avoidElements = strongElements.filter(element => !chart.usefulElements.includes(element));
  return {
    dayElement,
    dayLevel: getStrengthLevel(dayElement?.percent),
    dayTone: getStrengthTone(dayElement?.percent),
    strongElements,
    weakElements,
    avoidElements: avoidElements.length ? avoidElements : strongElements,
  };
}

function getElementBalance(chart: BaziChart | null, element?: ElementName) {
  return chart?.elements.find(item => item.name === element);
}

function getTenGodRole(chart: BaziChart | null, element?: ElementName): TenGodRole {
  if (!chart || !element) return 'neutral';
  if (chart.elementBasis === 'three-pillars-estimate') return 'uncertain';
  if (chart.usefulElements.includes(element)) return 'beneficial';
  const balance = getElementBalance(chart, element);
  if (balance?.tone === 'weak') return 'balancer';
  if (balance?.tone === 'strong') return 'overload';
  return 'neutral';
}

function getTenGodRoleText(role: TenGodRole) {
  if (role === 'beneficial') return '分布补偏';
  if (role === 'balancer') return '偏少元素';
  if (role === 'overload') return '较显元素';
  if (role === 'uncertain') return '三柱估算';
  return '十神结构';
}

function TenGodMark({ value, element, chart }: { value: string; element?: ElementName; chart: BaziChart | null }) {
  const role = getTenGodRole(chart, element);
  return (
    <small className="bazi-ten-god" data-ten-god={value} data-role={role} title={getTenGodRoleText(role)}>
      {value || '—'}
    </small>
  );
}

function HiddenStemMarks({ pillar, chart }: { pillar: BaziDisplayPillar; chart: BaziChart | null }) {
  if (!pillar.hiddenStemProfiles.length) return <em>—</em>;
  return (
    <em className="bazi-hidden-stems">
      {pillar.hiddenStemProfiles.map((item, index) => {
        const role = getTenGodRole(chart, item.element);
        return (
          <span key={`${item.stem}-${index}`} data-qi={item.qi} data-role={role}>
            <small>{item.qi}</small>
            <b data-element={item.element}>{item.stem}</b>
            <i data-ten-god={item.tenGod}>{item.tenGod}</i>
          </span>
        );
      })}
    </em>
  );
}

function getCurveCoordinate(point: BaziLuckCurvePoint, index: number, total: number) {
  const width = 640;
  const height = 160;
  const padX = 28;
  const padY = 18;
  const x = total <= 1 ? width / 2 : padX + (index / (total - 1)) * (width - padX * 2);
  const y = height - padY - ((point.score - 18) / 70) * (height - padY * 2);
  return { x, y };
}

function getCurvePolyline(points: BaziLuckCurvePoint[]) {
  return points
    .map((point, index) => {
      const { x, y } = getCurveCoordinate(point, index, points.length);
      return `${x},${y}`;
    })
    .join(' ');
}

function isAuxiliaryPillar(pillar: BaziDisplayPillar): pillar is BaziAuxiliaryPillar {
  return 'subLabel' in pillar;
}

function getBaziBirthLine(form: BirthFormState) {
  const date = `${form.year}年${form.month}月${form.day}日`;
  const time = formatBirthFormTime(form);
  const place = [form.province, form.city].filter(Boolean).join(' / ') || '未填地点';
  const gender = form.gender === 'male' ? '男' : '女';
  return `${date} · ${time} · ${place} · ${gender}`;
}

function InsightCard({ insight, active, onSelect }: { insight: BaziInsight; active: boolean; onSelect: () => void }) {
  return (
    <button type="button" className="bazi-insight-card" data-active={active} data-insight={insight.id} onClick={onSelect}>
      <strong>{insight.title}</strong>
      <span>{insight.summary}</span>
    </button>
  );
}

function BaziPeriodCard({
  profile,
  label,
  subLabel,
  footer,
  current,
  disabled,
  onClick,
  chart,
}: {
  profile: BaziPeriodCardProfile;
  label: string;
  subLabel: string;
  footer: string;
  current: boolean;
  disabled: boolean;
  onClick: () => void;
  chart: BaziChart | null;
}) {
  return (
    <button
      type="button"
      className="bazi-period-card"
      data-current={current}
      onClick={onClick}
      disabled={disabled}
    >
      <span className="bazi-period-meta">
        {label}
        <small>{subLabel}</small>
      </span>
      <div className="bazi-period-glyph" aria-label={`${label}${profile.ganZhi}`}>
        <div>
          <b data-element={profile.stemElement}>{profile.stem || '—'}</b>
          <TenGodMark value={profile.tenGodStem || '—'} element={profile.stemElement} chart={chart} />
        </div>
        <div>
          <b data-element={profile.branchElement}>{profile.branch || '—'}</b>
          <TenGodMark value={profile.tenGodBranch || '—'} element={profile.branchElement} chart={chart} />
        </div>
      </div>
      <em>{footer}</em>
    </button>
  );
}

interface BaziPageClientProps {
  initialChart?: BaziChart | null;
  initialForm?: BirthFormState | null;
  initialTargetYear?: number;
  initialTargetMonth?: number;
  initialTargetDay?: number;
  initialTargetHour?: number;
  initialTargetMinute?: number;
  initialInsightId?: BaziInsight['id'];
}

export default function BaziPageClient({
  initialChart = null,
  initialForm = null,
  initialTargetYear = defaultTargetYear(),
  initialTargetMonth = defaultTargetMonth(),
  initialTargetDay = defaultTargetDay(),
  initialTargetHour = defaultTargetHour(),
  initialTargetMinute = defaultTargetMinute(),
  initialInsightId = 'temperament',
}: BaziPageClientProps) {
  const initialActiveInsight = initialChart?.insights.find(item => item.id === initialInsightId)?.id
    ?? initialChart?.insights[0]?.id
    ?? initialInsightId;
  const initialClassicQuery = initialChart
    ? getBaziInsightClassicQuery(initialChart.insights.find(item => item.id === initialActiveInsight) ?? initialChart.insights[0])
    : '月令 十神 流年';
  const [chart, setChart] = useState<BaziChart | null>(initialChart);
  const [generatedForm, setGeneratedForm] = useState<BirthFormState>(initialForm ?? DEMO_FORM);
  const [targetYear, setTargetYear] = useState(() => String(initialTargetYear));
  const [generatedTargetYear, setGeneratedTargetYear] = useState(() => initialTargetYear);
  const [targetMonth, setTargetMonth] = useState(() => String(initialTargetMonth));
  const [generatedTargetMonth, setGeneratedTargetMonth] = useState(() => initialTargetMonth);
  const [targetDay, setTargetDay] = useState(() => String(initialTargetDay));
  const [generatedTargetDay, setGeneratedTargetDay] = useState(() => initialTargetDay);
  const [targetTime, setTargetTime] = useState(() => formatTargetTime(initialTargetHour, initialTargetMinute));
  const [generatedTargetHour, setGeneratedTargetHour] = useState(() => initialTargetHour);
  const [generatedTargetMinute, setGeneratedTargetMinute] = useState(() => initialTargetMinute);
  const [activeInsight, setActiveInsight] = useState<BaziInsight['id']>(initialActiveInsight);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [shareFallbackUrl, setShareFallbackUrl] = useState('');
  const [reviewCopied, setReviewCopied] = useState(false);
  const [reviewText, setReviewText] = useState('');
  const [classicQuery, setClassicQuery] = useState(initialClassicQuery);
  const [aiDraft, setAiDraft] = useState({ id: 0, text: '', autoSend: false });
  const [activeCurve, setActiveCurve] = useState<BaziLuckCurveDomain>('overall');
  const [selectedAiProvider, setSelectedAiProvider] = useState<AiProviderChoice>(DEFAULT_AI_PROVIDER_CHOICE);
  const [showAllRelations, setShowAllRelations] = useState(false);
  const [mobileView, setMobileView] = useState<MobileView>('chart');
  const [mobileToolsOpen, setMobileToolsOpen] = useState(false);
  const [activeWorkbenchModule, setActiveWorkbenchModule] = useState<BaziWorkbenchModuleId>('bazi-chart');
  const pillarTableRef = useRef<HTMLDivElement>(null);
  const activeReference = useMemo(
    () => chart?.birthInfo.referenceId
      ? getFamousReference(chart.birthInfo.referenceId, chart.birthInfo.referenceRevision)
      : undefined,
    [chart?.birthInfo.referenceId, chart?.birthInfo.referenceRevision],
  );

  useEffect(() => {
    if (!chart || typeof window === 'undefined') return;
    let frame = 0;
    const syncVisibleModule = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        const offset = window.matchMedia('(max-width: 1100px)').matches ? 130 : 280;
        const sections = BAZI_WORKBENCH_MODULES.flatMap(module => {
          const element = document.getElementById(module.id);
          return element ? [{ id: module.id, top: element.getBoundingClientRect().top }] : [];
        });
        const reached = sections.filter(section => section.top <= offset);
        const nextId = (reached.at(-1) ?? sections[0])?.id;
        if (nextId) setActiveWorkbenchModule(current => current === nextId ? current : nextId);
      });
    };
    const syncHashModule = () => {
      const hashId = window.location.hash.slice(1) as BaziWorkbenchModuleId;
      if (BAZI_WORKBENCH_MODULES.some(module => module.id === hashId)) {
        setActiveWorkbenchModule(hashId);
        return;
      }
      syncVisibleModule();
    };

    syncHashModule();
    const delayedSync = window.setTimeout(syncHashModule, 800);
    window.addEventListener('scroll', syncVisibleModule, { passive: true });
    window.addEventListener('resize', syncVisibleModule);
    window.addEventListener('hashchange', syncHashModule);
    window.addEventListener('popstate', syncHashModule);
    return () => {
      window.clearTimeout(delayedSync);
      window.cancelAnimationFrame(frame);
      window.removeEventListener('scroll', syncVisibleModule);
      window.removeEventListener('resize', syncVisibleModule);
      window.removeEventListener('hashchange', syncHashModule);
      window.removeEventListener('popstate', syncHashModule);
    };
  }, [chart]);

  const observedYear = normalizeTargetYear(targetYear);
  const observedMonth = normalizeTargetMonth(targetMonth);
  const observedDay = normalizeTargetDay(targetDay, observedYear, observedMonth);
  const [targetHourText, targetMinuteText] = targetTime.split(':');
  const observedHour = normalizeTargetHour(targetHourText);
  const observedMinute = normalizeTargetMinute(targetMinuteText);
  const shareNeedsRefresh = Boolean(chart) &&
    (observedYear !== generatedTargetYear
      || observedMonth !== generatedTargetMonth
      || observedDay !== generatedTargetDay
      || observedHour !== generatedTargetHour
      || observedMinute !== generatedTargetMinute);

  const syncBaziUrl = (
    sourceForm: BirthFormState,
    nextTargetYear: number,
    nextTargetMonth: number,
    nextTargetDay: number,
    nextTargetHour: number,
    nextTargetMinute: number,
    nextInsightId: BaziInsight['id'] = activeInsight,
  ) => {
    if (typeof window === 'undefined') return;
    const params = activeReference
      ? new URLSearchParams({ ref: activeReference.id, revision: String(activeReference.revision) })
      : formToSearchParams(sourceForm);
    params.set('ty', String(nextTargetYear));
    params.set('tm', String(nextTargetMonth));
    params.set('td', String(nextTargetDay));
    params.set('th', String(nextTargetHour));
    params.set('tmi', String(nextTargetMinute));
    params.set('insight', nextInsightId);
    window.history.replaceState({}, '', `/bazi?${params.toString()}`);
  };

  const generateFromForm = async (
    sourceForm: BirthFormState,
    nextTargetYear: number,
    nextTargetMonth: number,
    nextTargetDay: number,
    nextTargetHour: number,
    nextTargetMinute: number,
    options: { syncUrl?: boolean } = {},
    birthInfo = activeReference ? famousReferenceToBirthInfo(activeReference) : formToBirthInfo(sourceForm),
    nextInsightId: BaziInsight['id'] = 'temperament',
  ) => {
    setLoading(true);
    setError('');
    setCopied(false);
    setShareFallbackUrl('');
    setReviewCopied(false);
    setReviewText('');
    try {
      const nextChart = await requestBazi(
        birthInfo,
        sourceForm.unknownTime,
        nextTargetYear,
        nextTargetMonth,
        nextTargetDay,
        nextTargetHour,
        nextTargetMinute,
      );
      const nextInsight = nextChart.insights.find(item => item.id === nextInsightId) ?? nextChart.insights[0];
      setChart(nextChart);
      setShowAllRelations(false);
      setMobileView('chart');
      setActiveWorkbenchModule('bazi-chart');
      setActiveInsight(nextInsight.id);
      setClassicQuery(getBaziInsightClassicQuery(nextInsight));
      setAiDraft({ id: 0, text: '', autoSend: false });
      setGeneratedForm(sourceForm);
      setGeneratedTargetYear(nextTargetYear);
      setGeneratedTargetMonth(nextTargetMonth);
      setGeneratedTargetDay(nextTargetDay);
      setGeneratedTargetHour(nextTargetHour);
      setGeneratedTargetMinute(nextTargetMinute);
      if (options.syncUrl) {
        syncBaziUrl(sourceForm, nextTargetYear, nextTargetMonth, nextTargetDay, nextTargetHour, nextTargetMinute, nextInsight.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '八字排盘失败，请稍后再试');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    setSelectedAiProvider(readStoredAiProviderChoice());
    const params = new URLSearchParams(window.location.search);
    const formData = searchParamsToForm(params);
    const nextTargetYear = normalizeTargetYear(params.get('ty'));
    const nextTargetMonth = normalizeTargetMonth(params.get('tm'));
    const nextTargetDay = normalizeTargetDay(params.get('td'), nextTargetYear, nextTargetMonth);
    const nextTargetHour = normalizeTargetHour(params.get('th'));
    const nextTargetMinute = normalizeTargetMinute(params.get('tmi'));
    const nextInsightId = normalizeInsightId(params.get('insight')) ?? 'temperament';

    if (formData?.year && !initialChart) {
      const fullForm: BirthFormState = { ...DEMO_FORM, ...formData };
      setTargetYear(String(nextTargetYear));
      setTargetMonth(String(nextTargetMonth));
      setTargetDay(String(nextTargetDay));
      setTargetTime(formatTargetTime(nextTargetHour, nextTargetMinute));
      generateFromForm(
        fullForm,
        nextTargetYear,
        nextTargetMonth,
        nextTargetDay,
        nextTargetHour,
        nextTargetMinute,
        {},
        undefined,
        nextInsightId,
      );
      return;
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const selectedInsight = useMemo(
    () => chart?.insights.find(item => item.id === activeInsight) ?? chart?.insights[0],
    [activeInsight, chart],
  );
  const classicEntries = useMemo(
    () => chart ? getBaziClassicEntries(selectedInsight?.summary ?? '八字总览', chart).slice(0, 4) : [],
    [chart, selectedInsight],
  );
  const allClassicEntries = useMemo(() => getAllBaziClassicEntries(), []);
  const allClassicPassages = useMemo(() => getAllBaziClassicPassages(), []);
  const classicPassages = useMemo(
    () => chart ? searchBaziClassicPassages(classicQuery || selectedInsight?.summary || '八字总览', chart, 4) : [],
    [chart, classicQuery, selectedInsight],
  );
  const currentAnnualNote = useMemo(
    () => chart?.luck.annualNotes.find(note => note.ganZhi === chart.luck.currentAnnual?.ganZhi)
      ?? chart?.luck.annualNotes.find(note => note.label.startsWith(String(chart.luck.currentYear))),
    [chart],
  );
  const displayPillars = useMemo(
    () => chart ? [...chart.pillars, ...chart.luck.auxiliaryPillars] : [],
    [chart],
  );

  useEffect(() => {
    const table = pillarTableRef.current;
    if (!table || typeof window === 'undefined') return;

    let active = true;
    const resetToNatalPillars = () => {
      if (active && window.matchMedia('(max-width: 420px)').matches) {
        table.scrollLeft = 0;
      }
    };
    const frame = window.requestAnimationFrame(resetToNatalPillars);
    void document.fonts?.ready.then(resetToNatalPillars);

    return () => {
      active = false;
      window.cancelAnimationFrame(frame);
    };
  }, [displayPillars]);
  const shareUrl = useMemo(() => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const params = activeReference
      ? new URLSearchParams({ ref: activeReference.id, revision: String(activeReference.revision) })
      : formToSearchParams(generatedForm);
    params.set('ty', String(generatedTargetYear));
    params.set('tm', String(generatedTargetMonth));
    params.set('td', String(generatedTargetDay));
    params.set('th', String(generatedTargetHour));
    params.set('tmi', String(generatedTargetMinute));
    params.set('insight', activeInsight);
    return `${origin}/bazi?${params.toString()}`;
  }, [
    activeInsight,
    activeReference,
    generatedForm,
    generatedTargetDay,
    generatedTargetHour,
    generatedTargetMinute,
    generatedTargetMonth,
    generatedTargetYear,
  ]);
  const ziweiUrl = useMemo(
    () => activeReference
      ? `/chart?ref=${encodeURIComponent(activeReference.id)}&revision=${activeReference.revision}`
      : `/chart?${formToSearchParams(generatedForm).toString()}`,
    [activeReference, generatedForm],
  );
  const changeBirthUrl = useMemo(
    () => activeReference
      ? '/chart?view=bazi&intent=edit'
      : `/chart?view=bazi&intent=edit&${formToSearchParams(generatedForm).toString()}`,
    [activeReference, generatedForm],
  );
  const chatSessionKey = useMemo(
    () => chart ? getBaziNatalChatKey(chart) : 'empty',
    [chart],
  );
  const strengthProfile = useMemo(
    () => chart ? getBaziStrengthProfile(chart) : null,
    [chart],
  );
  const activeCurvePoints = useMemo(
    () => chart ? chart.luck.luckCurves[activeCurve] : [],
    [activeCurve, chart],
  );
  const activeCurveTab = BAZI_CURVE_TABS.find(item => item.id === activeCurve) ?? BAZI_CURVE_TABS[0];

  const handleDemo = async () => {
    const nextTargetYear = defaultTargetYear();
    const nextTargetMonth = defaultTargetMonth();
    const nextTargetDay = defaultTargetDay();
    const nextTargetHour = defaultTargetHour();
    const nextTargetMinute = defaultTargetMinute();
    setTargetYear(String(nextTargetYear));
    setTargetMonth(String(nextTargetMonth));
    setTargetDay(String(nextTargetDay));
    setTargetTime(formatTargetTime(nextTargetHour, nextTargetMinute));
    await generateFromForm(
      DEMO_FORM,
      nextTargetYear,
      nextTargetMonth,
      nextTargetDay,
      nextTargetHour,
      nextTargetMinute,
      { syncUrl: true },
    );
  };

  const handleRefreshTargetYear = async () => {
    if (!chart) return;
    const nextTargetYear = normalizeTargetYear(targetYear);
    const nextTargetMonth = normalizeTargetMonth(targetMonth);
    const nextTargetDay = normalizeTargetDay(targetDay, nextTargetYear, nextTargetMonth);
    setTargetYear(String(nextTargetYear));
    setTargetMonth(String(nextTargetMonth));
    setTargetDay(String(nextTargetDay));
    setTargetTime(formatTargetTime(observedHour, observedMinute));
    await generateFromForm(
      generatedForm,
      nextTargetYear,
      nextTargetMonth,
      nextTargetDay,
      observedHour,
      observedMinute,
      { syncUrl: true },
      undefined,
      activeInsight,
    );
  };

  const handleSelectReference = async (nextYear: number, nextMonth = observedMonth, nextDay = observedDay) => {
    if (!chart || loading) return;
    const normalizedYear = normalizeTargetYear(nextYear);
    const normalizedMonth = normalizeTargetMonth(nextMonth);
    const normalizedDay = normalizeTargetDay(nextDay, normalizedYear, normalizedMonth);
    setTargetYear(String(normalizedYear));
    setTargetMonth(String(normalizedMonth));
    setTargetDay(String(normalizedDay));
    await generateFromForm(
      generatedForm,
      normalizedYear,
      normalizedMonth,
      normalizedDay,
      observedHour,
      observedMinute,
      { syncUrl: true },
      undefined,
      activeInsight,
    );
  };

  const handleCopyShareLink = async () => {
    try {
      setShareFallbackUrl('');
      if (shareNeedsRefresh) {
        setError('观察时刻已修改，请先更新目标时刻，再复制当前结果链接。');
        return;
      }
      syncBaziUrl(generatedForm, observedYear, observedMonth, observedDay, observedHour, observedMinute, activeInsight);
      await writeClipboardText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setShareFallbackUrl(shareUrl);
      setError('自动复制受限，已在下方显示链接，可手动复制。');
    }
  };

  const handleSelectInsight = (insight: BaziInsight) => {
    setActiveInsight(insight.id);
    setClassicQuery(getBaziInsightClassicQuery(insight));
    setShareFallbackUrl('');
    setReviewCopied(false);
    setReviewText('');
    if (chart) {
      syncBaziUrl(
        generatedForm,
        generatedTargetYear,
        generatedTargetMonth,
        generatedTargetDay,
        generatedTargetHour,
        generatedTargetMinute,
        insight.id,
      );
    }
  };

  const handleAiProviderChange = (provider: AiProviderChoice) => {
    setSelectedAiProvider(provider);
    writeStoredAiProviderChoice(provider);
  };

  const handleMobileViewKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    currentView: MobileView,
  ) => {
    let nextView: MobileView | null = null;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      nextView = currentView === 'chart' ? 'reading' : 'chart';
    } else if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      nextView = currentView === 'chart' ? 'reading' : 'chart';
    } else if (event.key === 'Home') {
      nextView = 'chart';
    } else if (event.key === 'End') {
      nextView = 'reading';
    }
    if (!nextView) return;

    event.preventDefault();
    setMobileView(nextView);
    requestAnimationFrame(() => {
      document.getElementById(`bazi-mobile-${nextView}-tab`)?.focus();
    });
  };

  const handleWorkbenchModuleTop = (moduleId: BaziWorkbenchModuleId) => {
    setActiveWorkbenchModule(moduleId);
    const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
    document.getElementById(moduleId)?.scrollIntoView({ behavior, block: 'start' });
  };

  const handleRunInsightQuestion = () => {
    if (!selectedInsight || !chart) return;
    const text = buildBaziInsightAiPrompt(selectedInsight, chart.luck.currentYear);
    setClassicQuery(getBaziInsightClassicQuery(selectedInsight));
    setMobileView('reading');
    setAiDraft(prev => ({ id: prev.id + 1, text, autoSend: true }));
  };

  const handleCopyReviewNote = async () => {
    if (!chart || !selectedInsight) return;
    const note = buildBaziReviewNote(chart, selectedInsight);
    setError('');
    setReviewText(note);
    setReviewCopied(false);
    try {
      await writeClipboardText(note);
      setReviewCopied(true);
      window.setTimeout(() => setReviewCopied(false), 1800);
    } catch {
      setReviewCopied(false);
    }
  };

  return (
    <main className="bazi-shell">
      <header className="bazi-header">
        <Link href="/" className="chart-back">‹ 首页</Link>
        <span>玄枢八字</span>
        <nav aria-label="八字页面导航">
          <Link href="/chart?view=bazi">排盘入口</Link>
          <Link href={chart ? ziweiUrl : '/chart'}>紫微</Link>
          <Link href="/heming">合盘</Link>
          <Link href="/library">古籍</Link>
        </nav>
      </header>

      <section className="bazi-hero">
        <div className="bazi-copy">
          <h1>八字命理工作台</h1>
          <p>生辰资料从统一入口进入，八字页只保留四柱、岁运、五行、依据和追问。先看原局，再联动大运、流年与流月。</p>
        </div>
        <div className="bazi-status">
          <strong>{chart ? chart.dayMaster.title : '等待生辰资料'}</strong>
          <span>{chart ? chart.summary : '先从排盘入口录入一次出生信息，再进入八字盘面。'}</span>
          <div className="bazi-status-actions">
            {chart ? (
              <>
                <a href="#bazi-ai" onClick={() => setMobileView('reading')}>智能解读</a>
                <Link href={changeBirthUrl}>换生辰</Link>
                <button type="button" onClick={handleCopyShareLink}>{copied ? '已复制' : '复制链接'}</button>
              </>
            ) : (
              <>
                <Link href="/chart?view=bazi">录入生辰</Link>
                <button type="button" onClick={handleDemo} disabled={loading}>{loading ? '示例整理中' : '看示例盘'}</button>
              </>
            )}
          </div>
        </div>
      </section>

      {!chart ? (
        <section className="bazi-entry-gate" aria-label="八字统一入口提示">
          <div className="bazi-entry-copy">
            <span>排盘入口</span>
            <h2>先录入一次生辰，再选择紫微或八字</h2>
            <p>八字页不再放第二套出生信息表单。这样用户只维护一份出生资料，后续切换紫微命盘、八字四柱和分享链接都会更清楚。</p>
            {error && <div className="bazi-result-alert" role="alert"><strong>提示</strong><span>{error}</span></div>}
            <div className="bazi-entry-actions">
              <Link href="/chart?view=bazi">录入生辰</Link>
              <button type="button" onClick={handleDemo} disabled={loading}>{loading ? '示例整理中' : '查看示例盘'}</button>
            </div>
          </div>
          <div className="bazi-entry-steps" aria-label="排盘录入路径">
            <div><span>01</span><strong>录入生辰</strong><p>公历生日、出生地、时辰和性别只填一次。</p></div>
            <div><span>02</span><strong>选择视图</strong><p>同一份资料可进入紫微命盘或八字四柱。</p></div>
            <div><span>03</span><strong>联看岁运</strong><p>进入八字后再选择大运、流年和流月。</p></div>
          </div>
        </section>
      ) : (
      <section className="bazi-workbench" data-mobile-view={mobileView}>
        <div className="bazi-mobile-view-switch" role="tablist" aria-label="切换八字工作区视图">
          <button
            id="bazi-mobile-chart-tab"
            type="button"
            role="tab"
            aria-selected={mobileView === 'chart'}
            aria-controls="bazi-chart"
            tabIndex={mobileView === 'chart' ? 0 : -1}
            data-view="chart"
            data-active={mobileView === 'chart'}
            onClick={() => setMobileView('chart')}
            onKeyDown={event => handleMobileViewKeyDown(event, 'chart')}
          >
            命盘
          </button>
          <button
            id="bazi-mobile-reading-tab"
            type="button"
            role="tab"
            aria-selected={mobileView === 'reading'}
            aria-controls="bazi-mobile-reading-panel"
            tabIndex={mobileView === 'reading' ? 0 : -1}
            data-view="reading"
            data-active={mobileView === 'reading'}
            onClick={() => setMobileView('reading')}
            onKeyDown={event => handleMobileViewKeyDown(event, 'reading')}
          >
            解读
          </button>
        </div>

        <div className="bazi-content-stack">
        <div
          className="bazi-chart-toolbar"
          data-mobile-panel="chart"
          data-mobile-active={mobileView === 'chart'}
          data-mobile-open={mobileToolsOpen}
        >
          <button
            type="button"
            className="bazi-mobile-tools-toggle"
            aria-expanded={mobileToolsOpen}
            onClick={() => setMobileToolsOpen(value => !value)}
          >
            <span>
              <strong>{generatedForm.name.trim() || '当前命例'}</strong>
              <small>流月定位 {generatedTargetYear}.{generatedTargetMonth}.{generatedTargetDay}</small>
            </span>
            <em>{mobileToolsOpen ? '收起设置' : '盘面设置'}</em>
            <i aria-hidden="true">⌄</i>
          </button>
          <div className="bazi-chart-toolbar-content">
          <div className="bazi-case-line">
            <span>当前命例</span>
            <strong>{generatedForm.name.trim() || '未命名命例'}</strong>
            <p>{getBaziBirthLine(generatedForm)}</p>
          </div>
          <div className="bazi-view-actions" aria-label="命盘视图切换">
            <Link href={ziweiUrl}>紫微命盘</Link>
            <span>八字四柱</span>
            <Link href={changeBirthUrl}>换生辰</Link>
          </div>
          <div className="bazi-observe-inline">
            <label>
              <span>观察年</span>
              <input
                type="number"
                min={MIN_TARGET_YEAR}
                max={MAX_TARGET_YEAR}
                value={targetYear}
                onChange={event => {
                  setTargetYear(event.target.value);
                  setCopied(false);
                  setShareFallbackUrl('');
                }}
                onBlur={() => setTargetYear(String(normalizeTargetYear(targetYear)))}
              />
            </label>
            <label>
              <span>观察月</span>
              <input
                type="number"
                min={1}
                max={12}
                value={targetMonth}
                onChange={event => {
                  setTargetMonth(event.target.value);
                  setCopied(false);
                  setShareFallbackUrl('');
                }}
                onBlur={() => setTargetMonth(String(normalizeTargetMonth(targetMonth)))}
              />
            </label>
            <label>
              <span>观察日</span>
              <input
                type="number"
                min={1}
                max={31}
                value={targetDay}
                onChange={event => {
                  setTargetDay(event.target.value);
                  setCopied(false);
                  setShareFallbackUrl('');
                }}
                onBlur={() => setTargetDay(String(normalizeTargetDay(targetDay, observedYear, observedMonth)))}
              />
            </label>
            <label>
              <span>观察时刻</span>
              <input
                type="time"
                step={60}
                value={targetTime}
                onChange={event => {
                  setTargetTime(event.target.value);
                  setCopied(false);
                  setShareFallbackUrl('');
                }}
                onBlur={() => setTargetTime(formatTargetTime(observedHour, observedMinute))}
              />
            </label>
            <button type="button" onClick={handleRefreshTargetYear} disabled={loading}>更新目标时刻</button>
            <button type="button" onClick={handleCopyShareLink}>{copied ? '已复制' : '复制链接'}</button>
            <small className="bazi-observe-note">按北京时间联动大运、流年、节气月、流日与流时；日柱采用本盘相同的子初换日口径。</small>
          </div>
          <nav className="bazi-module-nav" aria-label="八字模块置顶">
            <span>模块置顶</span>
            <div>
              {BAZI_WORKBENCH_MODULES.map(module => (
                <button
                  key={module.id}
                  type="button"
                  aria-pressed={activeWorkbenchModule === module.id}
                  data-active={activeWorkbenchModule === module.id}
                  onClick={() => handleWorkbenchModuleTop(module.id)}
                >
                  {module.label}
                </button>
              ))}
            </div>
          </nav>
          {shareNeedsRefresh && <p className="bazi-share-stale">观察时刻已修改，更新后再分享当前结果。</p>}
          {shareFallbackUrl && (
            <label className="bazi-share-fallback">
              <span>手动复制链接</span>
              <input
                readOnly
                value={shareFallbackUrl}
                aria-label="八字分享链接"
                onFocus={event => event.currentTarget.select()}
                onClick={event => event.currentTarget.select()}
              />
            </label>
          )}
          {error && (
            <div className="bazi-result-alert" role="alert">
              <strong>{shareNeedsRefresh ? '结果等待更新' : '提示'}</strong>
              <span>{error}</span>
            </div>
          )}
          </div>
        </div>
        <div
          id="bazi-chart"
          className="bazi-main-panel"
          role="tabpanel"
          aria-labelledby="bazi-mobile-chart-tab"
          data-mobile-panel="chart"
          data-mobile-active={mobileView === 'chart'}
        >
          <div className="bazi-panel-head">
            <span>{chart?.solarText ?? '公历生日'}</span>
            <strong>{chart ? `${chart.lunarText} · 目标${chart.luck.currentYear}年${chart.luck.currentMonth}月${chart.luck.currentDay}日 ${formatTargetTime(chart.luck.currentHour, chart.luck.currentMinute)}` : '农历信息'}</strong>
          </div>

          {activeReference && <ReferenceSourceCard reference={activeReference} />}

          {chart && (
            <div
              ref={pillarTableRef}
              className="bazi-pillar-table"
              style={{
                '--pillar-count': displayPillars.length,
              } as CSSProperties}
              role="table"
              aria-label="八字四柱排盘表"
            >
              <div className="bazi-pillar-table-row bazi-pillar-table-head" role="row">
                <span role="columnheader">联看</span>
                {displayPillars.map(pillar => (
                  <strong
                    key={pillar.key}
                    role="columnheader"
                    data-kind={isAuxiliaryPillar(pillar) ? 'aux' : 'natal'}
                    data-stem-element={pillar.stemElement}
                    data-branch-element={pillar.branchElement}
                  >
	                    <span>{pillar.label}{!isAuxiliaryPillar(pillar) && pillar.isApproximate ? ' · 待确认' : ''}</span>
                    <small>{isAuxiliaryPillar(pillar) ? pillar.subLabel : pillar.ganZhi}</small>
                  </strong>
                ))}
              </div>
              <div className="bazi-pillar-table-row bazi-stem-row" role="row">
                <span role="rowheader">天干</span>
                {displayPillars.map(pillar => (
                  <div
                    key={pillar.key}
                    className="bazi-glyph-cell"
                    role="cell"
                    data-kind={isAuxiliaryPillar(pillar) ? 'aux' : 'natal'}
	                    >
	                    <b data-element={pillar.stemElement}>{pillar.stem}</b>
	                    <TenGodMark value={pillar.tenGodStem} element={pillar.stemElement} chart={chart} />
	                  </div>
	                ))}
	              </div>
              <div className="bazi-pillar-table-row bazi-branch-row" role="row">
                <span role="rowheader">地支</span>
                {displayPillars.map(pillar => (
                  <div
                    key={pillar.key}
                    className="bazi-glyph-cell"
                    role="cell"
                    data-kind={isAuxiliaryPillar(pillar) ? 'aux' : 'natal'}
	                    >
	                    <b data-element={pillar.branchElement}>{pillar.branch}</b>
	                    <TenGodMark value={pillar.tenGodBranch} element={pillar.branchElement} chart={chart} />
	                  </div>
	                ))}
	              </div>
	              <div className="bazi-pillar-table-row" role="row">
	                <span role="rowheader">藏干</span>
	                {displayPillars.map(pillar => (
	                  <div key={pillar.key} role="cell" data-kind={isAuxiliaryPillar(pillar) ? 'aux' : 'natal'}>
	                    <HiddenStemMarks pillar={pillar} chart={chart} />
	                  </div>
	                ))}
	              </div>
	              <div className="bazi-pillar-table-row" role="row">
	                <span role="rowheader">地势</span>
	                {displayPillars.map(pillar => (
	                  <em key={pillar.key} role="cell" data-kind={isAuxiliaryPillar(pillar) ? 'aux' : 'natal'}>
	                    {isAuxiliaryPillar(pillar) ? '—' : pillar.lifeStage || '—'}
	                  </em>
	                ))}
	              </div>
	              <div className="bazi-pillar-table-row" role="row">
                <span role="rowheader">纳音</span>
                {displayPillars.map(pillar => (
                  <em key={pillar.key} role="cell" data-kind={isAuxiliaryPillar(pillar) ? 'aux' : 'natal'}>
                    {pillar.naYin || '—'}
                  </em>
                ))}
              </div>
              <div className="bazi-pillar-table-row" role="row">
                <span role="rowheader">旬空</span>
                {displayPillars.map(pillar => (
                  <em key={pillar.key} role="cell" data-kind={isAuxiliaryPillar(pillar) ? 'aux' : 'natal'}>
                    {pillar.xunKong || '—'}
                  </em>
                ))}
              </div>
            </div>
          )}

          <div className="bazi-context-row">
            <span>胎元：{chart?.birthInfo.unknownTime ? '待时辰确认' : chart?.taiYuan ?? '—'}</span>
            <span>命宫：{chart?.birthInfo.unknownTime ? '待时辰确认' : chart?.mingGong ?? '—'}</span>
            <span>身宫：{chart?.birthInfo.unknownTime ? '待时辰确认' : chart?.shenGong ?? '—'}</span>
          </div>

          {chart && <BaziSimilarCases chart={chart} form={generatedForm} />}

          {chart && <p className="bazi-ten-god-note">十神颜色用于区分五行分布状态，不代表已经完成旺衰或喜忌判定。</p>}

          {chart && (
            <details className="bazi-methodology">
              <summary>排盘口径与未计算项</summary>
              <div>
                <p><strong>历法边界</strong>{chart.methodology.pillarBoundary}</p>
                <p><strong>子时规则</strong>{chart.methodology.dayBoundary}</p>
                <p><strong>时间校正</strong>{chart.methodology.timeBasis}</p>
                <p><strong>起运方法</strong>{chart.methodology.luckStart}</p>
                <p><strong>未自动判定</strong>{chart.methodology.notCalculated.join('、')}</p>
              </div>
            </details>
          )}

          {chart && (
            <div className="bazi-luck-section">
              <div className="bazi-luck-summary">
                <div>
                  <span>起运</span>
                  <strong>{chart.luck.startAgeText}</strong>
                  <p>{chart.birthInfo.unknownTime ? `${chart.luck.direction} · 起运日期待时辰确认` : `${chart.luck.direction} · 约 ${chart.luck.startSolar} 起运`}</p>
                </div>
                <div>
                  <span>当前大运</span>
                  <strong>{chart.luck.currentDaYun?.ganZhi ?? '未入大运'}</strong>
                  <p>{chart.luck.currentDaYun ? `${chart.luck.currentDaYun.startDate} 起，至 ${chart.luck.currentDaYun.endDateExclusive} 前` : chart.luck.direction === '待确认' ? '出生时刻跨节界，暂不显示唯一大运' : '当前日期未落入已列出的大运段'}</p>
                </div>
                <div>
                  <span>观察流月</span>
                  <strong>{chart.luck.currentLiuYue?.ganZhi ?? '—'}</strong>
                  <p>{chart.luck.currentYear}年{chart.luck.currentMonth}月{chart.luck.currentDay}日 · {chart.luck.currentLiuYue?.monthName ?? '—'}月 · {chart.luck.currentLiuYue?.tenGodStem ?? '待生成'}</p>
                </div>
                <div>
                  <span>观察流日 · 流时</span>
                  <strong>{chart.luck.currentLiuRi?.ganZhi ?? '—'} · {chart.luck.currentLiuShi?.ganZhi ?? '—'}</strong>
                  <p>{formatTargetTime(chart.luck.currentHour, chart.luck.currentMinute)} · 日干{chart.luck.currentLiuRi?.tenGodStem ?? '—'} · 时干{chart.luck.currentLiuShi?.tenGodStem ?? '—'}</p>
                </div>
              </div>
              {chart.luck.observationNote && <p className="bazi-observation-note">{chart.luck.observationNote}</p>}

              <div id="bazi-dayun" className="bazi-da-yun-board">
                <div className="bazi-luck-title">
                  <span>大运排布</span>
                  <strong>点选一运，主表右侧同步辅助柱</strong>
                </div>
                <div className="bazi-da-yun-track" aria-label="大运排布">
                  {chart.luck.daYuns.filter(item => !item.isBeforeStart).map(daYun => (
                    <BaziPeriodCard
                      key={`${daYun.index}-${daYun.ganZhi}`}
                      profile={daYun}
                      label={daYun.yearRange}
                      subLabel={daYun.ageRange}
                      footer={`${daYun.startDate} 起 · ${daYun.xunKong ? `旬空 ${daYun.xunKong}` : '旬空 —'}`}
	                      current={daYun.isCurrent}
	                      disabled={loading}
		                      chart={chart}
		                      onClick={() => {
	                        const start = parseYmd(daYun.startDate);
	                        const end = parseYmd(daYun.endDateExclusive);
	                        const observationKey = chart.luck.currentYear * 10_000 + chart.luck.currentMonth * 100 + chart.luck.currentDay;
	                        const inDaYun = observationKey >= start.key && observationKey < end.key;
	                        handleSelectReference(
	                          inDaYun ? chart.luck.currentYear : start.year,
	                          inDaYun ? chart.luck.currentMonth : start.month,
	                          inDaYun ? chart.luck.currentDay : start.day,
	                        );
	                      }}
                    />
                  ))}
                </div>
              </div>

              <div id="bazi-liunian" className="bazi-annual-board">
                <div className="bazi-luck-title">
                  <span>当前大运相关流年</span>
                  <strong>交运年可能前后跨两运，按观察日期归属</strong>
                </div>
                <div className="bazi-annual-track" aria-label="当前大运相关流年排布">
                  {chart.luck.annualFortunes.map(year => (
                    <BaziPeriodCard
                      key={year.year}
                      profile={year}
                      label={`${year.year}年`}
                      subLabel={`虚岁${year.age} · 大运${year.daYunGanZhi}`}
                      footer={year.xunKong ? `旬空 ${year.xunKong}` : '旬空 —'}
	                      current={year.year === chart.luck.currentYear}
	                      onClick={() => handleSelectReference(year.year, chart.luck.currentMonth, chart.luck.currentDay)}
	                      disabled={loading}
	                      chart={chart}
	                    />
                  ))}
                </div>
              </div>

              <div id="bazi-liuyue" className="bazi-month-board">
                <div className="bazi-luck-title">
                  <span>观察年流月</span>
                  <strong>点选流月，主表右侧同步</strong>
                </div>
                <div className="bazi-month-track" aria-label="观察年十二流月">
                  {chart.luck.monthlyFortunes.map(month => (
                    <BaziPeriodCard
                      key={`${month.month}-${month.ganZhi}`}
                      profile={month}
                      label={`${month.monthName}月`}
	                      subLabel={`${month.representativeYear}年${month.representativeMonth}月中旬 · 流年${month.annualGanZhi}`}
                      footer={month.xunKong ? `旬空 ${month.xunKong}` : '旬空 —'}
	                      current={month.isCurrent}
	                      onClick={() => handleSelectReference(month.representativeYear, month.representativeMonth, month.representativeDay)}
	                      disabled={loading}
	                      chart={chart}
	                    />
                  ))}
                </div>
              </div>

	              <div id="bazi-curve" className="bazi-curve-board">
	                <div className="bazi-luck-title">
	                  <span>岁运主题强度（非吉凶）</span>
	                  <strong>{activeCurveTab.helper}</strong>
	                </div>
	                <p className="bazi-curve-method">同一大运内按十神主题、五行重复与合冲刑害破等可见关系归一化比较，只表示结构关联密度，不是事业、财富、关系或健康分数。</p>
	                <div className="bazi-curve-tabs" aria-label="岁运结构维度">
	                  {BAZI_CURVE_TABS.map(tab => (
	                    <button
	                      key={tab.id}
	                      type="button"
	                      data-active={activeCurve === tab.id}
	                      onClick={() => setActiveCurve(tab.id)}
	                    >
	                      {tab.label}
	                    </button>
	                  ))}
	                </div>
	                {activeCurvePoints.length > 0 ? (
	                  <>
	                    <div className="bazi-curve-chart" aria-label="大运内流年主题相对显著度">
	                      <svg viewBox="0 0 640 180" role="img" aria-label="岁运主题相对显著度线，不代表吉凶高低">
	                        {[48, 96, 144].map(y => <line key={y} x1="28" x2="612" y1={y} y2={y} />)}
	                        <polyline points={getCurvePolyline(activeCurvePoints)} />
	                        {activeCurvePoints.map((point, index) => {
	                          const { x, y } = getCurveCoordinate(point, index, activeCurvePoints.length);
	                          return (
	                            <g key={point.year}>
                              <circle cx={x} cy={y} r={point.year === chart.luck.currentYear ? 5 : 3.5} data-current={point.year === chart.luck.currentYear} />
                              <text x={x} y="174">{point.year}</text>
                            </g>
                          );
                        })}
	                      </svg>
	                    </div>
	                    <div className="bazi-curve-list">
	                      {activeCurvePoints.map(point => (
	                        <button
	                          key={point.year}
                          type="button"
                          data-current={point.year === chart.luck.currentYear}
                          onClick={() => handleSelectReference(point.year, chart.luck.currentMonth, chart.luck.currentDay)}
                          disabled={loading}
                        >
	                          <span>{point.year}</span>
	                          <strong>{point.ganZhi}</strong>
	                          <em>{point.tenGod} · 结构参考</em>
	                          <small>{point.drivers.slice(0, 2).join('；')}</small>
	                        </button>
	                      ))}
	                    </div>
                  </>
                ) : (
                  <p className="bazi-empty-note">当前岁运资料不足，暂不生成结构线。</p>
                )}
              </div>

              <div id="bazi-relations" className="bazi-relation-board">
                <div className="bazi-luck-title">
                  <span>合冲刑害</span>
                  <strong>原局与大运、流年、流月联看</strong>
                </div>
                {chart.luck.relations.length > 0 ? (
                  <>
                    <div className="bazi-relation-grid">
                      {(showAllRelations ? chart.luck.relations : chart.luck.relations.slice(0, 4)).map(relation => (
                        <article key={relation.id} data-tone={relation.tone}>
                          <span>{relation.type}</span>
                          <strong>{relation.pattern}</strong>
                          <em>{relation.participants.join('、')}</em>
                          <p>{relation.note}</p>
                        </article>
                      ))}
                    </div>
                    {chart.luck.relations.length > 4 && (
                      <button
                        type="button"
                        className="bazi-relation-toggle"
                        aria-expanded={showAllRelations}
                        onClick={() => setShowAllRelations(value => !value)}
                      >
                        {showAllRelations ? '收起次要关系' : `查看其余 ${chart.luck.relations.length - 4} 项`}
                      </button>
                    )}
                  </>
                ) : (
                  <p className="bazi-empty-note">当前原局与所选岁运未检出明显合冲刑害，仍需结合五行气势和现实处境判断。</p>
                )}
              </div>

              <div className="bazi-timing-notes">
                {chart.luck.currentDaYunNote && (
                  <article className="bazi-timing-note" data-current="true">
                    <span>{chart.luck.currentDaYunNote.label}</span>
                    <strong>{chart.luck.currentDaYunNote.ganZhi} · {chart.luck.currentDaYunNote.tenGod}</strong>
                    <p>{chart.luck.currentDaYunNote.theme}</p>
                    <em>{chart.luck.currentDaYunNote.elementTone}</em>
                    <small>{chart.luck.currentDaYunNote.caution}</small>
                  </article>
                )}
                {currentAnnualNote && (
                  <article className="bazi-timing-note">
                    <span>{currentAnnualNote.label}</span>
                    <strong>{currentAnnualNote.ganZhi} · {currentAnnualNote.tenGod}</strong>
                    <p>{currentAnnualNote.theme}</p>
                    <em>{currentAnnualNote.opportunity}</em>
                    <small>{currentAnnualNote.caution}</small>
                  </article>
                )}
              </div>
            </div>
          )}

          <div className="bazi-insight-grid">
            {chart?.insights.map(insight => (
              <InsightCard
                key={insight.id}
                insight={insight}
                active={activeInsight === insight.id}
                onSelect={() => handleSelectInsight(insight)}
              />
            ))}
          </div>

          {selectedInsight && (
            <motion.div
              key={selectedInsight.id}
              className="bazi-reading-strip"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.24 }}
            >
              <strong>{selectedInsight.title}</strong>
              <p>{selectedInsight.summary}</p>
              <div className="bazi-reading-actions">
                <button type="button" onClick={handleRunInsightQuestion}>生成智能解读</button>
                <button type="button" onClick={handleCopyReviewNote}>
                  {reviewCopied ? '已复制摘要' : reviewText ? '摘要已生成' : '复制复盘摘要'}
                </button>
                <a href="#bazi-ai" onClick={() => setMobileView('reading')}>继续追问</a>
              </div>
              {reviewText && (
                <div className="bazi-review-note" aria-live="polite">
                  <div>
                    <span>{reviewCopied ? '已复制摘要' : '摘要已生成'}</span>
                    <small>{selectedInsight.title}</small>
                  </div>
                  <textarea
                    readOnly
                    rows={7}
                    value={reviewText}
                    aria-label="八字复盘摘要内容"
                    onFocus={event => event.currentTarget.select()}
                  />
                </div>
              )}
            </motion.div>
          )}
        </div>

        {chart && (
          <div
            id="bazi-mobile-reading-panel"
            className="bazi-ai-wide"
            role="tabpanel"
            aria-labelledby="bazi-mobile-reading-tab"
            data-mobile-panel="reading"
            data-mobile-active={mobileView === 'reading'}
            onClickCapture={() => setMobileView('reading')}
            onFocusCapture={() => setMobileView('reading')}
          >
            <BaziChatPanel
              key={chatSessionKey}
              chart={chart}
              draftPrompt={aiDraft.text}
              draftPromptId={aiDraft.id}
              draftAutoSend={aiDraft.autoSend}
              selectedProvider={selectedAiProvider}
              onProviderChange={handleAiProviderChange}
            />
          </div>
        )}
        </div>

        <aside
          className="bazi-side-panel"
          data-mobile-panel="chart"
          data-mobile-active={mobileView === 'chart'}
        >
          <div className="bazi-daymaster">
            <span>日主</span>
            <strong>{chart?.dayMaster.stem ?? '—'}</strong>
            <p>{chart?.dayMaster.yinYang ?? '—'}{chart?.dayMaster.element ?? ''} · {chart?.dayMaster.description ?? '输入出生信息后生成日主画像。'}</p>
          </div>

          {chart && (
            <div className="bazi-evidence-card">
              <div className="bazi-side-title">
                <span>月令与根气</span>
                <strong>{chart.structureEvidence.monthCommand.season} · {chart.structureEvidence.monthCommand.branch}月</strong>
              </div>
              <p>
                月令本气{chart.structureEvidence.monthCommand.mainStem}，对日主为{chart.structureEvidence.monthCommand.mainTenGod}。
                同气藏干{chart.structureEvidence.sameQiRoots.length
                  ? `见于${chart.structureEvidence.sameQiRoots.map(item => `${item.pillar}${item.branch}`).join('、')}`
                  : '未见'}；同类透干{chart.structureEvidence.peerStems.join('、') || '未见'}；生扶透干{chart.structureEvidence.resourceStems.join('、') || '未见'}。
              </p>
              <em>{chart.structureEvidence.note}</em>
            </div>
          )}

          <div className="bazi-elements">
            <div className="bazi-side-title">
              <span>五行气势</span>
              <strong>{chart ? `${chart.dominantElement}气较显` : '待生成'}</strong>
            </div>
            {chart?.elements.map(item => <ElementBar key={item.name} item={item} />)}
            {chart && <ElementBasisNote chart={chart} />}
          </div>

	          {chart && strengthProfile && (
	            <div className="bazi-strength-card">
              <div className="bazi-side-title">
                <span>五行分布观察</span>
                <strong data-tone={strengthProfile.dayTone}>{strengthProfile.dayLevel}</strong>
              </div>
              <div className="bazi-strength-row">
                <span>日主同五行占比</span>
                <strong>{chart.dayMaster.element}{strengthProfile.dayElement?.percent ?? 0}%</strong>
                <em>这里只展示简化分布，不等同完整旺衰、格局或喜用神判断。</em>
              </div>
              <div className="bazi-strength-pills" aria-label="五行分布提示">
                <div>
                  <span>补偏线索</span>
                  <p>{chart.usefulElements.map(element => <i key={element} data-element={element}>{element}</i>)}</p>
                </div>
                <div>
                  <span>占比较显</span>
                  <p>{strengthProfile.avoidElements.length ? strengthProfile.avoidElements.map(element => <i key={element} data-element={element}>{element}</i>) : <i>—</i>}</p>
                </div>
                <div>
                  <span>占比较少</span>
                  <p>{strengthProfile.weakElements.length ? strengthProfile.weakElements.map(element => <i key={element} data-element={element}>{element}</i>) : <i>—</i>}</p>
                </div>
              </div>
	            </div>
	          )}

	          {chart && (
	            <div className="bazi-health-card">
	              <div className="bazi-side-title">
	                <span>{chart.healthReference.title}</span>
	                <strong>非医学判断</strong>
	              </div>
	              <p>{chart.healthReference.summary}</p>
	              <div className="bazi-health-focus">
	                {chart.healthReference.focus.map(item => (
	                  <article key={item.element} data-tone={item.tone}>
	                    <span data-element={item.element}>{item.element}{item.percent}%</span>
	                    <strong>{item.tone === 'strong' ? '分布偏显' : item.tone === 'weak' ? '分布较少' : '分布中段'}</strong>
	                    <small>{item.rhythm}</small>
	                  </article>
	                ))}
	              </div>
	              <em>{chart.healthReference.safetyNote}</em>
	            </div>
	          )}

	          <div className="bazi-useful">
            <span>补偏线索（非喜用判定）</span>
            <strong>{chart?.usefulElements.join('、') ?? '—'}</strong>
            <p>{chart?.missingElements.length ? `盘面较少见：${chart.missingElements.join('、')}。` : '五行并非越平均越好，重点看是否流通、能否承载。'}</p>
          </div>

          <div id="bazi-evidence" className="bazi-classics">
            <span>古籍依据</span>
            <div className="bazi-classics-meter" aria-label={`当前整理 ${allClassicEntries.length} 组子平类原则`}>
              <strong>{allClassicEntries.length}</strong>
              <p>组子平原则，{allClassicPassages.length} 张可检索资料卡。原文短摘与编校摘要分别标示。</p>
            </div>
            <label className="bazi-classic-search">
              <span>检索依据</span>
              <input
                type="search"
                value={classicQuery}
                onChange={event => setClassicQuery(event.target.value)}
                placeholder="如：月令、财官、五行、流年"
              />
            </label>
            <div className="bazi-classic-passages">
              {classicPassages.map(passage => (
                <article key={passage.id}>
                  <span className="bazi-classic-meta">《{passage.source}》{passage.section}<i>{passage.textType}</i></span>
                  <strong>{passage.title}</strong>
                  {passage.textType === '原文短摘'
                    ? <blockquote>{passage.excerpt}</blockquote>
                    : <div className="bazi-classic-summary">{passage.excerpt}</div>}
                  <p>{passage.note}</p>
                  <em>盘面用法：{passage.chartUse}</em>
                  <em>边界：{passage.boundary}</em>
                  <a href={passage.sourceUrl} target="_blank" rel="noreferrer">核对篇目 ↗</a>
                </article>
              ))}
            </div>
            {classicEntries.map(entry => (
              <article key={entry.source}>
                <span className="bazi-classic-meta">《{entry.source}》<i>{entry.textType}</i></span>
                <p>{entry.topic}：{entry.principle}</p>
                <em>用法：{entry.usage}</em>
                <em>边界：{entry.boundary}</em>
                <a href={entry.sourceUrl} target="_blank" rel="noreferrer">核对书目 ↗</a>
              </article>
            ))}
            <p className="bazi-classics-note">原文短摘可沿篇目入口核对，编校摘要只用于说明阅读方法。<Link href="/library#bazi-classics">查看完整八字书目台账 →</Link></p>
          </div>

          <p className="bazi-safety">{chart?.safetyNote}</p>
        </aside>

      </section>
      )}
    </main>
  );
}
