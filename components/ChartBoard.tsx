'use client';
import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type {
  ZiweiChart,
  Palace,
  Star,
  ZiweiTransitLayer,
  ZiweiTransitPalace,
  ZiweiTransitScope,
} from '@/lib/ziwei/types';
import { BRANCHES, STEMS, ZIWEI_BRANCH_LAYOUT } from '@/lib/ziwei/constants';
import PalaceCell from './PalaceCell';
import TimeNav, {
  type TimeView,
  type ZiweiReadingContext,
  ZIWEI_SCOPE_META,
  getYearStemIndex,
  buildSiHuaOverlay,
} from './TimeNav';
import {
  formatZiweiTargetDate,
  formatZiweiTargetTime,
  getDefaultZiweiTargetMoment,
  normalizeZiweiTargetMoment,
  type ZiweiTargetMoment,
} from '@/lib/ziwei/time-navigation';

interface ChartBoardProps {
  chart: ZiweiChart;
  onStarSelect?: (star: Star, palace: Palace) => void;
  onPalaceSelect?: (palace: Palace | null) => void;
  onSiHuaClick?: (starName: string, siHua: string, view: TimeView) => void;
  onTimeContextChange?: (context: ZiweiReadingContext) => void;
}

const BRANCH_GRID_POS = Object.fromEntries(
  ZIWEI_BRANCH_LAYOUT.map(({ branch, row, col }) => [branch, [row + 1, col + 1]]),
) as Record<number, [number, number]>;

// 每个地支宫位在网格中的中心坐标（百分比）
const BRANCH_SVG_POS = Object.fromEntries(
  ZIWEI_BRANCH_LAYOUT.map(({ branch, row, col }) => [
    branch,
    [col * 25 + 12.5, row * 25 + 12.5],
  ]),
) as Record<number, [number, number]>;

// 绕盘面顺时针排列（用于三方四正四边形排序）
const CLOCKWISE_INDEX: Record<number, number> = {
  5: 0, 6: 1, 7: 2, 8: 3,
  9: 4, 10: 5,
  11: 6, 0: 7, 1: 8, 2: 9,
  3: 10, 4: 11,
};

function sortClockwise(branches: number[]): number[] {
  return [...branches].sort((a, b) => CLOCKWISE_INDEX[a] - CLOCKWISE_INDEX[b]);
}

const SIHUA_ORDER: Record<string, number> = { 禄: 0, 权: 1, 科: 2, 忌: 3 };

function getSiHuaEntries(data: Record<string, string>) {
  return Object.entries(data)
    .map(([star, siHua]) => ({ star, siHua }))
    .sort((a, b) => (SIHUA_ORDER[a.siHua] ?? 9) - (SIHUA_ORDER[b.siHua] ?? 9))
    .slice(0, 4);
}

/** 三方四正：本宫 + 对宫 + 两个三合宫 */
function getSanFangSiZheng(branch: number): [number, number, number, number] {
  return [
    branch,
    (branch + 6) % 12,   // 对宫
    (branch + 4) % 12,   // 三合1
    (branch + 8) % 12,   // 三合2
  ];
}

const ANIMATION_ORDER = [5, 6, 7, 8, 9, 10, 11, 0, 1, 2, 3, 4];
type StarDensity = 'full' | 'compact';
const TRANSIT_SCOPE_ORDER: ZiweiTransitScope[] = ['daxian', 'liunian', 'liuyue', 'liuri', 'liushi'];

function isTransitScope(value: string | null | undefined): value is ZiweiTransitScope {
  return Boolean(value && TRANSIT_SCOPE_ORDER.includes(value as ZiweiTransitScope));
}

function getInitialDaXianIndex(chart: ZiweiChart): number {
  if (chart.daXians[chart.currentDaXianIndex]) return chart.currentDaXianIndex;
  return chart.daXians.length > 0 ? 0 : -1;
}

function getDaXianIndexForYear(chart: ZiweiChart, year: number): number {
  const age = year - chart.birthInfo.year + 1;
  return chart.daXians.findIndex(daXian => age >= daXian.startAge && age <= daXian.endAge);
}

function getDaXianRequestKey(selectedDaXian: ZiweiChart['daXians'][number] | null) {
  return selectedDaXian
    ? `daxian:${selectedDaXian.startAge}-${selectedDaXian.endAge}`
    : '';
}

function getTransitRequestKey(
  scope: ZiweiTransitScope,
  selectedDaXian: ZiweiChart['daXians'][number] | null,
  target: ZiweiTargetMoment,
  exactLiunian = false,
) {
  if (scope === 'daxian') return getDaXianRequestKey(selectedDaXian);
  if (scope === 'liunian') {
    return exactLiunian
      ? `liunian:${formatZiweiTargetDate(target)}:${formatZiweiTargetTime(target)}`
      : `liunian:${target.year}`;
  }
  return `${scope}:${formatZiweiTargetDate(target)}:${formatZiweiTargetTime(target)}`;
}

function getRequiredScopes(view: TimeView, activeScope: ZiweiTransitScope): ZiweiTransitScope[] {
  if (view === 'mingpan') return [];
  if (view !== 'hecan') return [activeScope];
  return TRANSIT_SCOPE_ORDER.slice(0, TRANSIT_SCOPE_ORDER.indexOf(activeScope) + 1);
}

export default function ChartBoard({
  chart,
  onStarSelect,
  onPalaceSelect,
  onSiHuaClick,
  onTimeContextChange,
}: ChartBoardProps) {
  const [selectedBranch, setSelectedBranch] = useState<number | null>(null);
  const [timeView, setTimeView] = useState<TimeView>('mingpan');
  const [activeScope, setActiveScope] = useState<ZiweiTransitScope>('liunian');
  const [targetMoment, setTargetMoment] = useState<ZiweiTargetMoment>(() => getDefaultZiweiTargetMoment());
  const [selectedDaXianIndex, setSelectedDaXianIndex] = useState(() => getInitialDaXianIndex(chart));
  const [starDensity, setStarDensity] = useState<StarDensity>('full');
  const [transitLayers, setTransitLayers] = useState<Record<string, ZiweiTransitLayer>>({});
  const [transitLoadingKeys, setTransitLoadingKeys] = useState<string[]>([]);
  const [transitErrors, setTransitErrors] = useState<Record<string, string>>({});
  const [transitRetry, setTransitRetry] = useState(0);
  const [timeContextReady, setTimeContextReady] = useState(false);
  const transitCacheRef = useRef(new Map<string, ZiweiTransitLayer>());

  useEffect(() => {
    if (window.matchMedia('(max-width: 1100px), (max-height: 900px)').matches) {
      setStarDensity('compact');
    }
  }, []);

  useEffect(() => {
    setTimeContextReady(false);
    const params = typeof window === 'undefined' ? null : new URLSearchParams(window.location.search);
    const requestedView = params?.get('zv');
    const nextView: TimeView = isTransitScope(requestedView)
      || requestedView === 'hecan'
      ? requestedView
      : 'mingpan';
    const requestedScope = params?.get('zs');
    const nextScope = isTransitScope(nextView)
      ? nextView
      : isTransitScope(requestedScope)
      ? requestedScope
      : 'liunian';
    const fallbackMoment = getDefaultZiweiTargetMoment();
    const nextTargetMoment = normalizeZiweiTargetMoment({
      year: params?.get('zy'),
      month: params?.get('zm'),
      day: params?.get('zd'),
      hour: params?.get('zh'),
      minute: params?.get('zmi'),
    }, fallbackMoment);
    const requestedDaXianIndex = parseInt(params?.get('zdx') ?? '', 10);
    const matchedDaXianIndex = getDaXianIndexForYear(chart, nextTargetMoment.year);
    const nextDaXianIndex = Number.isInteger(requestedDaXianIndex) && chart.daXians[requestedDaXianIndex]
      ? requestedDaXianIndex
      : nextView !== 'mingpan' && matchedDaXianIndex >= 0
      ? matchedDaXianIndex
      : getInitialDaXianIndex(chart);

    setSelectedBranch(null);
    setTimeView(nextView);
    setActiveScope(nextScope);
    setTargetMoment(nextTargetMoment);
    setSelectedDaXianIndex(nextDaXianIndex);
    setTransitLayers({});
    setTransitLoadingKeys([]);
    setTransitErrors({});
    transitCacheRef.current.clear();
    setTimeContextReady(true);
  }, [chart]);

  const palaceMap: Record<number, Palace> = {};
  chart.palaces.forEach(p => { palaceMap[p.branch] = p; });

  const selectedDaXian = chart.daXians[selectedDaXianIndex] ?? null;
  const selectedDaXianIsCurrent = selectedDaXianIndex >= 0 && selectedDaXianIndex === chart.currentDaXianIndex;
  const exactLiunian = timeView === 'hecan'
    && TRANSIT_SCOPE_ORDER.indexOf(activeScope) > TRANSIT_SCOPE_ORDER.indexOf('liunian');
  const transitRequestKeys = Object.fromEntries(
    TRANSIT_SCOPE_ORDER.map(scope => [scope, getTransitRequestKey(scope, selectedDaXian, targetMoment, exactLiunian)]),
  ) as Record<ZiweiTransitScope, string>;
  const requiredTransitScopes = getRequiredScopes(timeView, activeScope);
  const requiredTransitKeys = requiredTransitScopes.map(scope => transitRequestKeys[scope]).filter(Boolean);
  const requiredTransitSignature = requiredTransitKeys.join('|');
  const transitByScope = Object.fromEntries(
    TRANSIT_SCOPE_ORDER.map(scope => [scope, transitLayers[transitRequestKeys[scope]] ?? null]),
  ) as Record<ZiweiTransitScope, ZiweiTransitLayer | null>;
  const activeDaXianTransit = requiredTransitScopes.includes('daxian') ? transitByScope.daxian : null;
  const activeLiunianTransit = requiredTransitScopes.includes('liunian') ? transitByScope.liunian : null;
  const activeTransit = timeView === 'mingpan' ? null : transitByScope[activeScope];
  const transitLoading = requiredTransitKeys.some(key => transitLoadingKeys.includes(key));
  const transitError = requiredTransitKeys.map(key => transitErrors[key]).find(Boolean) ?? '';
  const transitPalaceMap = new Map<number, ZiweiTransitPalace>(
    activeTransit?.palaces.map(palace => [palace.branch, palace]) ?? [],
  );
  const daxianPalaceMap = new Map<number, ZiweiTransitPalace>(
    activeDaXianTransit?.palaces.map(palace => [palace.branch, palace]) ?? [],
  );
  const liunianPalaceMap = new Map<number, ZiweiTransitPalace>(
    activeLiunianTransit?.palaces.map(palace => [palace.branch, palace]) ?? [],
  );
  const transitPalaceMaps = Object.fromEntries(
    TRANSIT_SCOPE_ORDER.map(scope => [
      scope,
      new Map<number, ZiweiTransitPalace>(
        transitByScope[scope]?.palaces.map(palace => [palace.branch, palace]) ?? [],
      ),
    ]),
  ) as Record<ZiweiTransitScope, Map<number, ZiweiTransitPalace>>;

  const targetDateLabel = formatZiweiTargetDate(targetMoment);
  const targetTimeLabel = formatZiweiTargetTime(targetMoment);
  const activeScopeFallbackLabel = activeScope === 'daxian'
    ? selectedDaXian ? `${selectedDaXian.startAge}–${selectedDaXian.endAge}岁大限` : '大限'
    : activeScope === 'liunian'
    ? `${targetMoment.year}年流年`
    : activeScope === 'liuyue'
    ? `${targetDateLabel}定位流月`
    : activeScope === 'liuri'
    ? `${targetDateLabel} ${targetTimeLabel}流日`
    : `${targetDateLabel} ${targetTimeLabel}流时`;
  const timeContextLabel = timeView === 'mingpan'
    ? '本命盘'
    : timeView === 'hecan'
    ? `${selectedDaXian ? `${selectedDaXian.startAge}–${selectedDaXian.endAge}岁大限 · ` : ''}${activeTransit?.label ?? activeScopeFallbackLabel}合参`
    : activeTransit?.label ?? activeScopeFallbackLabel;

  useEffect(() => {
    if (!timeContextReady || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (timeView === 'mingpan') {
      ['zv', 'zs', 'zy', 'zm', 'zd', 'zh', 'zmi', 'zdx'].forEach(key => params.delete(key));
    } else {
      params.set('zv', timeView);
      params.set('zs', activeScope);
      params.set('zdx', String(selectedDaXianIndex));
      if (activeScope !== 'daxian') params.set('zy', String(targetMoment.year));
      else params.delete('zy');
      if (activeScope === 'liuyue' || activeScope === 'liuri' || activeScope === 'liushi') {
        params.set('zm', String(targetMoment.month));
        params.set('zd', String(targetMoment.day));
      } else {
        params.delete('zm');
        params.delete('zd');
      }
      if (activeScope === 'liuyue' || activeScope === 'liuri' || activeScope === 'liushi') {
        params.set('zh', String(targetMoment.hour));
        params.set('zmi', String(targetMoment.minute));
      } else {
        params.delete('zh');
        params.delete('zmi');
      }
    }
    const query = params.toString();
    window.history.replaceState({}, '', query ? `${window.location.pathname}?${query}` : window.location.pathname);

    onTimeContextChange?.({
      view: timeView,
      activeScope,
      liunianYear: targetMoment.year,
      targetMonth: targetMoment.month,
      targetDay: targetMoment.day,
      targetHour: targetMoment.hour,
      targetMinute: targetMoment.minute,
      selectedDaXianIndex,
      daXianStartAge: selectedDaXian?.startAge,
      daXianEndAge: selectedDaXian?.endAge,
      label: timeContextLabel,
    });
  }, [
    activeScope,
    onTimeContextChange,
    selectedDaXian?.endAge,
    selectedDaXian?.startAge,
    selectedDaXianIndex,
    timeContextLabel,
    timeContextReady,
    timeView,
    targetMoment.day,
    targetMoment.hour,
    targetMoment.minute,
    targetMoment.month,
    targetMoment.year,
  ]);

  useEffect(() => {
    if (!requiredTransitSignature || timeView === 'mingpan') {
      setTransitLoadingKeys([]);
      setTransitErrors({});
      return;
    }

    const controller = new AbortController();
    const requests: { key: string; payload: Record<string, unknown> }[] = [];
    requiredTransitScopes.forEach(scope => {
      const key = transitRequestKeys[scope];
      if (!key) return;
      if (scope === 'daxian') {
        if (!selectedDaXian) return;
        requests.push({
          key,
          payload: {
            ...chart.birthInfo,
            scope,
            startAge: selectedDaXian.startAge,
            endAge: selectedDaXian.endAge,
          },
        });
        return;
      }
      if (scope === 'liunian') {
        requests.push({
          key,
          payload: exactLiunian
            ? {
                ...chart.birthInfo,
                scope,
                targetYear: targetMoment.year,
                targetMonth: targetMoment.month,
                targetDay: targetMoment.day,
                targetHour: targetMoment.hour,
                targetMinute: targetMoment.minute,
              }
            : { ...chart.birthInfo, scope, targetYear: targetMoment.year },
        });
        return;
      }
      requests.push({ key, payload: { ...chart.birthInfo, scope, ...targetMoment } });
    });

    setTransitErrors(current => {
      const next = { ...current };
      requests.forEach(request => { delete next[request.key]; });
      return next;
    });

    const missingRequests = requests.filter(request => {
      const cached = transitCacheRef.current.get(request.key);
      if (!cached) return true;
      setTransitLayers(current => ({ ...current, [request.key]: cached }));
      return false;
    });

    if (missingRequests.length === 0) {
      setTransitLoadingKeys(current => current.filter(key => !requiredTransitKeys.includes(key)));
      return;
    }

    setTransitLoadingKeys(current => [...new Set([...current, ...missingRequests.map(request => request.key)])]);
    missingRequests.forEach(request => {
      fetch('/api/ziwei/transit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request.payload),
        signal: controller.signal,
      })
        .then(async response => {
          const data = await response.json();
          if (!response.ok) throw new Error(data.error ?? '限运盘暂时没有生成');
          return data as ZiweiTransitLayer;
        })
        .then(layer => {
          transitCacheRef.current.set(request.key, layer);
          setTransitLayers(current => ({ ...current, [request.key]: layer }));
        })
        .catch(error => {
          if (controller.signal.aborted) return;
          setTransitErrors(current => ({
            ...current,
            [request.key]: error instanceof Error ? error.message : '限运盘暂时没有生成',
          }));
        })
        .finally(() => {
          if (controller.signal.aborted) return;
          setTransitLoadingKeys(current => current.filter(key => key !== request.key));
        });
    });

    return () => controller.abort();
  }, [
    chart.birthInfo,
    requiredTransitSignature,
    selectedDaXian,
    targetMoment,
    timeView,
    transitRetry,
  ]);

  const handleDaXianChange = (index: number) => {
    const nextDaXian = chart.daXians[index];
    if (!nextDaXian) return;

    setSelectedDaXianIndex(index);
    setSelectedBranch(null);
    onPalaceSelect?.(null);
    const firstYear = chart.birthInfo.year + nextDaXian.startAge - 1;
    const lastYear = chart.birthInfo.year + nextDaXian.endAge - 1;
    setTargetMoment(current => normalizeZiweiTargetMoment({
      ...current,
      year: Math.min(lastYear, Math.max(firstYear, current.year)),
    }, current));
  };

  const handleTargetMomentChange = (target: ZiweiTargetMoment) => {
    const nextTarget = normalizeZiweiTargetMoment(target, targetMoment);
    setTargetMoment(nextTarget);
    setSelectedBranch(null);
    onPalaceSelect?.(null);
    const matchingDaXianIndex = getDaXianIndexForYear(chart, nextTarget.year);
    if (matchingDaXianIndex >= 0) setSelectedDaXianIndex(matchingDaXianIndex);
  };

  const handleActiveScopeChange = (scope: ZiweiTransitScope) => {
    setActiveScope(scope);
    setSelectedBranch(null);
    onPalaceSelect?.(null);
  };

  // 合参以当前聚焦层四化为主标记、大限四化为次标记；其他层在盘心保留。
  const daxianOverlayData: Record<string, string> = (() => {
    if (activeDaXianTransit) return activeDaXianTransit.siHua;
    if (requiredTransitScopes.includes('daxian') && selectedDaXian) {
      const dxPalace = chart.palaces.find(p => p.branch === selectedDaXian.palaceBranch);
      if (dxPalace) return buildSiHuaOverlay(dxPalace.stem);
    }
    return {};
  })();
  const activeOverlayData: Record<string, string> = activeScope === 'daxian'
    ? daxianOverlayData
    : activeTransit?.siHua ?? (activeScope === 'liunian'
      ? buildSiHuaOverlay(getYearStemIndex(targetMoment.year))
      : {});
  const overlayData = timeView === 'mingpan' ? {} : activeOverlayData;
  const overlayLabel = timeView === 'mingpan' ? undefined : ZIWEI_SCOPE_META[activeScope].marker;
  const secondaryOverlayData = timeView === 'hecan' && activeScope !== 'daxian' ? daxianOverlayData : {};

  const buildReadingPalace = (branch: number): Palace | null => {
    const natalPalace = palaceMap[branch];
    if (!natalPalace) return null;

    if (timeView === 'hecan') {
      const daxianPalace = daxianPalaceMap.get(branch);
      const liunianPalace = liunianPalaceMap.get(branch);
      const activePalace = transitPalaceMaps[activeScope].get(branch);
      const labels = requiredTransitScopes
        .map(scope => transitByScope[scope]?.label)
        .filter(Boolean)
        .join(' · ');

      return {
        ...natalPalace,
        name: activePalace?.name ?? liunianPalace?.name ?? daxianPalace?.name ?? natalPalace.name,
        originName: natalPalace.name,
        daxianName: daxianPalace?.name,
        liunianName: liunianPalace?.name,
        liuyueName: transitPalaceMaps.liuyue.get(branch)?.name,
        liuriName: transitPalaceMaps.liuri.get(branch)?.name,
        liushiName: transitPalaceMaps.liushi.get(branch)?.name,
        viewScope: 'hecan',
        transitLabel: labels || undefined,
        isMingGong: activePalace?.name === '命宫',
        stars: [
          ...natalPalace.stars,
          ...(daxianPalace?.stars ?? []),
          ...(liunianPalace?.stars ?? []),
        ],
        jiangqian12: liunianPalace?.jiangqian12 ?? daxianPalace?.jiangqian12 ?? natalPalace.jiangqian12,
        suiqian12: liunianPalace?.suiqian12 ?? daxianPalace?.suiqian12 ?? natalPalace.suiqian12,
      };
    }

    const transitPalace = transitPalaceMap.get(branch);
    if (!transitPalace || timeView === 'mingpan') return natalPalace;
    return {
      ...natalPalace,
      name: transitPalace.name,
      originName: natalPalace.name,
      viewScope: timeView,
      transitLabel: activeTransit?.label,
      isMingGong: transitPalace.name === '命宫',
      stars: [...natalPalace.stars, ...transitPalace.stars],
      jiangqian12: transitPalace.jiangqian12 ?? natalPalace.jiangqian12,
      suiqian12: transitPalace.suiqian12 ?? natalPalace.suiqian12,
    };
  };

  const handleTimeViewChange = (nextView: TimeView) => {
    setTimeView(nextView);
    setSelectedBranch(null);
    onPalaceSelect?.(null);
  };

  const handlePalaceClick = (branch: number) => {
    if (timeView !== 'mingpan' && (transitLoading || Boolean(transitError))) return;
    const isDeselecting = selectedBranch === branch;
    setSelectedBranch(prev => prev === branch ? null : branch);
    if (!isDeselecting) {
      const palace = buildReadingPalace(branch);
      if (palace) onPalaceSelect?.(palace);
    } else {
      onPalaceSelect?.(null);
    }
  };

  // 三方四正
  const sanFangBranches = selectedBranch !== null ? getSanFangSiZheng(selectedBranch) : null;
  const sanFangSet = sanFangBranches ? new Set(sanFangBranches) : null;
  const selectedReadingPalace = selectedBranch === null ? null : buildReadingPalace(selectedBranch);
  const selectedNatalPalace = selectedBranch === null ? null : palaceMap[selectedBranch] ?? null;
  const selectedMainStars = selectedNatalPalace?.stars
    .filter(star => star.type === 'major')
    .map(star => star.name) ?? [];
  const selectedStarText = selectedMainStars.length
    ? selectedMainStars.join('、')
    : selectedNatalPalace?.borrowedStars?.length
    ? `空宫，借${selectedNatalPalace.borrowedStars.join('、')}`
    : '空宫，对宫亦无主星';
  const relationItems = sanFangBranches?.map((branch, index) => ({
    branch,
    role: ['本宫', '对宫', '三合', '三合'][index],
    palace: buildReadingPalace(branch),
  })) ?? [];
  const natalSiHuaData = chart.palaces.reduce<Record<string, string>>((result, palace) => {
    palace.stars.forEach(star => {
      if (star.siHua && (!star.scope || star.scope === 'origin')) result[star.name] = star.siHua;
    });
    return result;
  }, {});
  const siHuaGroups = timeView === 'hecan'
    ? [
        ...(activeScope === 'daxian' ? [] : [{ label: '限四化', tone: 'daxian', entries: getSiHuaEntries(daxianOverlayData) }]),
        { label: `${ZIWEI_SCOPE_META[activeScope].marker}四化`, tone: activeScope, entries: getSiHuaEntries(activeOverlayData) },
      ]
    : timeView !== 'mingpan'
    ? [{ label: `${ZIWEI_SCOPE_META[activeScope].marker}四化`, tone: activeScope, entries: getSiHuaEntries(activeOverlayData) }]
    : [{ label: '生年四化', tone: 'origin', entries: getSiHuaEntries(natalSiHuaData) }];

  return (
    <div className="ziwei-board-shell w-full select-none" data-time-view={timeView}>
      {/* 时间导航轴 */}
      <TimeNav
        chart={chart}
        view={timeView}
        activeScope={activeScope}
        targetMoment={targetMoment}
        selectedDaXianIndex={selectedDaXianIndex}
        overlayLayers={requiredTransitScopes.flatMap(scope => transitByScope[scope] ? [transitByScope[scope]] : []) as ZiweiTransitLayer[]}
        onViewChange={handleTimeViewChange}
        onScopeChange={handleActiveScopeChange}
        onTargetMomentChange={handleTargetMomentChange}
        onDaXianChange={handleDaXianChange}
      />

      {timeView !== 'mingpan' && (
        <div
          className="ziwei-transit-strip"
          data-state={transitError ? 'error' : transitLoading ? 'loading' : 'ready'}
          role={transitError ? 'alert' : 'status'}
          aria-live="polite"
        >
          <span className="ziwei-transit-dot" aria-hidden="true" />
          <span>
            {transitError
              ? transitError
              : transitLoading
              ? timeView === 'hecan'
                ? `正在对齐本命与${requiredTransitScopes.map(scope => ZIWEI_SCOPE_META[scope].label).join('、')}十二宫…`
                : `正在排${ZIWEI_SCOPE_META[activeScope].label}十二宫与四化…`
              : timeView === 'hecan' && activeTransit
              ? `${timeContextLabel} · ${requiredTransitScopes.length + 1}层宫位与四化已对齐`
              : activeTransit
              ? `${activeTransit.label} · 已展开十二宫${activeScope === 'daxian' || activeScope === 'liunian' ? '、动态曜' : ''}与四化`
              : '正在准备限运盘…'}
          </span>
          {transitError && (
            <button type="button" onClick={() => setTransitRetry(value => value + 1)}>重新生成</button>
          )}
        </div>
      )}

      {/* 命盘标题 */}
      <motion.div
        initial={{ opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        className="ziwei-board-heading mb-3"
      >
        <div className="text-center">
          <div className="text-[10px] tracking-[0.5em] uppercase mb-1" style={{ color: 'var(--t-faint)' }}>
            Zi Wei Dou Shu
          </div>
          <h2 className="text-[15px] tracking-[0.18em] font-medium" style={{ color: 'var(--t-accent)', fontFamily: 'var(--font)' }}>
            {chart.birthInfo.name ? `${chart.birthInfo.name} · ` : ''}紫微斗数{
              timeView === 'mingpan'
                ? '命盘'
                : timeView === 'hecan'
                ? `合参至${ZIWEI_SCOPE_META[activeScope].label}`
                : `${ZIWEI_SCOPE_META[activeScope].label}盘`
            }
          </h2>
        </div>
        <div className="ziwei-star-density" role="group" aria-label="命盘显示方式">
          <button
            type="button"
            data-active={starDensity === 'compact'}
            aria-pressed={starDensity === 'compact'}
            title="适屏总览：保留主星、辅星、煞曜和行运辅助星"
            onClick={() => setStarDensity('compact')}
          >
            适屏
          </button>
          <button
            type="button"
            data-active={starDensity === 'full'}
            aria-pressed={starDensity === 'full'}
            title="全星细看：显示杂曜与十二神，手机可横向查看"
            onClick={() => setStarDensity('full')}
          >
            全星
          </button>
        </div>
      </motion.div>

      {/* 4x4 命盘网格（含 SVG 叠加层） */}
      <div
        className="ziwei-chart-scroll"
        data-star-density={starDensity}
        data-time-view={timeView}
        aria-busy={transitLoading}
      >
        <div
          className="ziwei-chart-square grid rounded-xl overflow-hidden relative"
          style={{
            width: '100%',
            aspectRatio: '1 / 1',
            gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
            gridTemplateRows: 'repeat(4, minmax(0, 1fr))',
            gap: '1px',
          }}
        >
        {ANIMATION_ORDER.map((branch, i) => {
          const [row, col] = BRANCH_GRID_POS[branch];
          const palace = palaceMap[branch];
          const transitPalace = transitPalaceMap.get(branch);
          const daxianPalace = daxianPalaceMap.get(branch);
          const liunianPalace = liunianPalaceMap.get(branch);
          const combinedLayers = timeView === 'hecan'
            ? [
                {
                  scope: 'origin' as const,
                  marker: '本',
                  palaceName: palace?.name ?? '—',
                  isMing: palace?.isMingGong,
                  isShen: palace?.isShenGong,
                },
                ...requiredTransitScopes.map(scope => {
                  const layerPalace = transitPalaceMaps[scope].get(branch);
                  return {
                    scope,
                    marker: ZIWEI_SCOPE_META[scope].marker,
                    palaceName: layerPalace?.name ?? '—',
                    isMing: layerPalace?.name === '命宫',
                  };
                }),
              ]
            : undefined;
          if (!palace) return null;
          return (
            <div
              key={branch}
              className="ziwei-palace-slot"
              style={{
                gridRow: row,
                gridColumn: col,
                minWidth: 0,
                minHeight: 0,
                overflow: 'hidden',
              }}
            >
              <PalaceCell
                palace={palace}
                onClick={() => handlePalaceClick(branch)}
                onStarClick={(star) => {
                  if (timeView !== 'mingpan' && (transitLoading || Boolean(transitError))) return;
                  setSelectedBranch(branch);
                  onStarSelect?.(star, buildReadingPalace(branch) ?? palace);
                }}
                isSelected={selectedBranch === branch}
                isSanFang={!!(sanFangSet?.has(branch) && selectedBranch !== branch)}
                isSelectedDaXian={requiredTransitScopes.includes('daxian') && activeDaXianTransit?.palaceBranch === branch}
                isTransitMing={activeTransit?.palaceBranch === branch}
                transitPalace={transitPalace}
                transitScope={activeScope}
                combined={timeView === 'hecan'}
                secondaryTransitPalace={timeView === 'hecan' ? daxianPalace : undefined}
                yearlyTransitPalace={timeView === 'hecan' ? liunianPalace : undefined}
                combinedLayers={combinedLayers}
                compact={starDensity === 'compact'}
                delay={i * 0.04}
                overlayStarSiHua={Object.keys(overlayData).length > 0 ? overlayData : undefined}
                overlayLabel={overlayLabel}
                primaryOverlayScope={activeScope}
                secondaryOverlayStarSiHua={Object.keys(secondaryOverlayData).length > 0 ? secondaryOverlayData : undefined}
                secondaryOverlayLabel={timeView === 'hecan' ? '限' : undefined}
                onSiHuaClick={(starName, siHua, scope) => {
                  if (timeView !== 'mingpan' && (transitLoading || Boolean(transitError))) return;
                  setSelectedBranch(branch);
                  onSiHuaClick?.(starName, siHua, scope ?? timeView);
                }}
              />
            </div>
          );
        })}

        {/* 盘心：基础事实、当前观察层，以及选宫后的三方四正导航。 */}
        <motion.div
          data-testid="ziwei-chart-center"
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: 0.5 }}
          className="palace-center-tile"
          data-selected={Boolean(selectedReadingPalace)}
          data-uncertain={Boolean(chart.birthInfo.unknownTime)}
          style={{ gridRow: '2 / 4', gridColumn: '2 / 4' }}
        >
          <header className="ziwei-center-head">
            <div>
              <span>{selectedReadingPalace ? '三方四正' : '盘心'}</span>
              <strong>{selectedReadingPalace ? `${selectedReadingPalace.name} · ${BRANCHES[selectedReadingPalace.branch]}` : timeContextLabel}</strong>
            </div>
            {selectedReadingPalace && (
              <button
                type="button"
                aria-label="清除宫位选择"
                title="清除宫位选择"
                onClick={() => {
                  setSelectedBranch(null);
                  onPalaceSelect?.(null);
                }}
              >
                ×
              </button>
            )}
          </header>

          {chart.birthInfo.unknownTime && (
            <p className="ziwei-center-uncertain">时辰待核，命身宫与运限均为暂排</p>
          )}

          {selectedReadingPalace && selectedNatalPalace ? (
            <div className="ziwei-center-selected">
              <div className="ziwei-center-palace-facts">
                <span>本宫主星</span>
                <strong>{selectedStarText}</strong>
                {timeView === 'hecan' ? (
                  <small>
                    本·{selectedReadingPalace.originName ?? selectedNatalPalace.name}
                    {requiredTransitScopes.map(scope => {
                      const name = scope === 'daxian'
                        ? selectedReadingPalace.daxianName
                        : scope === 'liunian'
                        ? selectedReadingPalace.liunianName
                        : scope === 'liuyue'
                        ? selectedReadingPalace.liuyueName
                        : scope === 'liuri'
                        ? selectedReadingPalace.liuriName
                        : selectedReadingPalace.liushiName;
                      return name ? `　${ZIWEI_SCOPE_META[scope].marker}·${name}` : '';
                    })}
                  </small>
                ) : selectedReadingPalace.originName && (
                  <small>本命落宫 · {selectedReadingPalace.originName}</small>
                )}
              </div>
              <div className="ziwei-center-relations" role="group" aria-label={`${selectedReadingPalace.name}三方四正`}>
                {relationItems.map(item => (
                  <button
                    key={`${item.role}-${item.branch}`}
                    type="button"
                    disabled={item.branch === selectedBranch}
                    aria-current={item.branch === selectedBranch ? 'true' : undefined}
                    onClick={() => handlePalaceClick(item.branch)}
                  >
                    <small>{item.role} · {BRANCHES[item.branch]}</small>
                    <strong>{item.palace?.name ?? '宫位'}</strong>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="ziwei-center-overview">
              <dl className="ziwei-center-facts">
                <div><dt>命主</dt><dd>{chart.soulMaster}</dd></div>
                <div><dt>身主</dt><dd>{chart.bodyMaster}</dd></div>
                <div><dt>命宫</dt><dd>{BRANCHES[chart.mingGongBranch]}</dd></div>
                <div><dt>身宫</dt><dd>{BRANCHES[chart.shenGongBranch]}</dd></div>
                <div><dt>五行局</dt><dd>{chart.wuxingJuName}</dd></div>
              </dl>

              {timeView === 'hecan' && (activeTransit || transitLoading) ? (
                <div className="ziwei-center-layer-grid" data-count={requiredTransitScopes.length}>
                  {requiredTransitScopes.map(scope => {
                    const layer = transitByScope[scope];
                    const detail = scope === 'daxian'
                      ? layer ? `${layer.startAge}–${layer.endAge}岁` : ''
                      : scope === 'liunian'
                      ? layer ? `虚岁${layer.nominalAge}` : ''
                      : scope === 'liushi'
                      ? layer?.timeLabel ?? ''
                      : layer?.solarDate ?? '';
                    return (
                      <div key={scope} data-scope={scope} data-active={scope === activeScope}>
                        <small>{ZIWEI_SCOPE_META[scope].label}</small>
                        <strong>{layer ? `${layer.heavenlyStem}${layer.earthlyBranch}` : '整理中'}</strong>
                        <span>{layer ? `命宫${BRANCHES[layer.palaceBranch]}${detail ? ` · ${detail}` : ''}` : '十二宫对齐中'}</span>
                      </div>
                    );
                  })}
                </div>
              ) : timeView !== 'mingpan' && (activeTransit || transitLoading) && (
                <div className="ziwei-center-layer-single">
                  <small>
                    {transitLoading
                      ? `${ZIWEI_SCOPE_META[activeScope].label}排布中`
                      : activeScope === 'daxian'
                      ? (selectedDaXianIsCurrent ? '当前大限' : '所选大限')
                      : ZIWEI_SCOPE_META[activeScope].label}
                  </small>
                  <strong>{activeTransit ? `${activeTransit.heavenlyStem}${activeTransit.earthlyBranch}` : '整理中'}</strong>
                  <span>
                    {activeTransit
                      ? `命宫${BRANCHES[activeTransit.palaceBranch]} · ${activeScope === 'daxian'
                        ? `${activeTransit.startAge}–${activeTransit.endAge}岁`
                        : activeScope === 'liunian'
                        ? `虚岁${activeTransit.nominalAge}`
                        : activeScope === 'liushi'
                        ? activeTransit.timeLabel
                        : activeTransit.solarDate}`
                      : '十二宫对齐中'}
                  </span>
                </div>
              )}
            </div>
          )}

          <div className="ziwei-center-sihua">
            {siHuaGroups.map(group => (
              <div key={group.label} data-scope={group.tone}>
                <small>{group.label}</small>
                <span>
                  {group.entries.length
                    ? group.entries.map(item => <i key={`${item.star}-${item.siHua}`}>{item.siHua}·{item.star}</i>)
                    : <i>{transitLoading ? '整理中' : '暂无四化资料'}</i>}
                </span>
              </div>
            ))}
          </div>

          <footer className="ziwei-center-foot">
            <span>{selectedReadingPalace ? '点关系宫切换，点 × 返回盘心' : '点任一宫位，盘心展开三方四正'}</span>
            <small>{chart.lunarInfo.lunarYear}·{chart.lunarInfo.isLeapMonth ? '闰' : ''}{chart.lunarInfo.lunarMonth}·{chart.lunarInfo.lunarDay}</small>
          </footer>
        </motion.div>

        {/* 三方四正连线位于盘心内容上方，保持不可交互。 */}
        <AnimatePresence>
          {sanFangBranches !== null && (
            <motion.div
              data-testid="ziwei-sanfang-overlay"
              key={`sf-${selectedBranch}`}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.3 }}
              className="pointer-events-none"
              style={{
                position: 'absolute',
                inset: 0,
                zIndex: 24,
              }}
            >
              <svg
                width="100%"
                height="100%"
                xmlns="http://www.w3.org/2000/svg"
                style={{ display: 'block' }}
              >
                {(() => {
                  // 三角形（三方）+ 一条直线（对宫）
                  const p0 = BRANCH_SVG_POS[sanFangBranches[0]]; // 本宫
                  const p1 = BRANCH_SVG_POS[sanFangBranches[1]]; // 对宫
                  const p2 = BRANCH_SVG_POS[sanFangBranches[2]]; // 三合1
                  const p3 = BRANCH_SVG_POS[sanFangBranches[3]]; // 三合2
                  const dash = "6,5";
                  const underlay = "var(--chart-paper-raised)";
                  const stroke = "var(--ac-dim)";
                  const sw = "1.8";
                  const drawLine = (key: string, from: [number, number], to: [number, number]) => (
                    <g key={key}>
                      <line
                        x1={`${from[0]}%`} y1={`${from[1]}%`}
                        x2={`${to[0]}%`} y2={`${to[1]}%`}
                        stroke={underlay} strokeWidth="3.5"
                        strokeOpacity="0.62" strokeLinecap="round"
                      />
                      <line
                        x1={`${from[0]}%`} y1={`${from[1]}%`}
                        x2={`${to[0]}%`} y2={`${to[1]}%`}
                        stroke={stroke} strokeWidth={sw}
                        strokeOpacity="0.82" strokeDasharray={dash} strokeLinecap="round"
                        vectorEffect="non-scaling-stroke"
                      />
                    </g>
                  );
                  return (
                    <>
                      {/* 对宫直线：本宫 ↔ 对宫（穿过中心） */}
                      {drawLine('opposite', p0, p1)}
                      {/* 三合三角形：本宫 → 三合1 → 三合2 → 本宫 */}
                      {drawLine('triad-a', p0, p2)}
                      {drawLine('triad-b', p2, p3)}
                      {drawLine('triad-c', p3, p0)}
                      {/* 四个宫位中心标记点 */}
                      {[p0, p1, p2, p3].map((p, i) => (
                        <circle
                          key={i}
                          cx={`${p[0]}%`} cy={`${p[1]}%`}
                          r="3"
                          fill={i === 0 ? 'rgba(152,82,90,0.88)' : 'rgba(46,102,95,0.66)'}
                          stroke="rgba(248,251,249,0.96)"
                          strokeWidth="2"
                        />
                      ))}
                    </>
                  );
                })()}
              </svg>
            </motion.div>
          )}
        </AnimatePresence>
        </div>
      </div>

      {/* 图例 */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.7 }}
        className="mt-3 flex items-center justify-center gap-2 text-[9px] flex-wrap"
      >
        {[
          { h: '化禄', c: 'text-teal-500 border-teal-500/30' },
          { h: '化权', c: 'text-sky-500 border-sky-500/30' },
          { h: '化科', c: 'text-cyan-500 border-cyan-500/30' },
          { h: '化忌', c: 'text-rose-500 border-rose-500/30' },
        ].map(({ h, c }) => (
          <span key={h} className={`border px-1.5 py-0.5 rounded-full font-medium ${c}`}>{h}</span>
        ))}
        <span className="px-1.5 py-0.5 rounded-full" style={{ color: 'var(--t-faint)', border: '1px solid var(--t-border)' }}>
          点击宫位看三方四正
        </span>
      </motion.div>
    </div>
  );
}
