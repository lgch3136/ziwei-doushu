'use client';

import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { STEMS, SI_HUA_TABLE } from '@/lib/ziwei/constants';
import type {
  ZiweiChart,
  ZiweiTransitLayer,
  ZiweiTransitScope,
} from '@/lib/ziwei/types';
import {
  formatZiweiTargetDate,
  formatZiweiTargetTime,
  normalizeLiunianYear,
  normalizeZiweiTargetMoment,
  type ZiweiTargetMoment,
} from '@/lib/ziwei/time-navigation';

export type TimeView = 'mingpan' | ZiweiTransitScope | 'hecan';

export const ZIWEI_SCOPE_META: Record<ZiweiTransitScope, { label: string; marker: string }> = {
  daxian: { label: '大限', marker: '限' },
  liunian: { label: '流年', marker: '年' },
  liuyue: { label: '流月', marker: '月' },
  liuri: { label: '流日', marker: '日' },
  liushi: { label: '流时', marker: '时' },
};

export interface ZiweiReadingContext {
  view: TimeView;
  activeScope: ZiweiTransitScope;
  liunianYear: number;
  targetMonth: number;
  targetDay: number;
  targetHour: number;
  targetMinute: number;
  selectedDaXianIndex: number;
  daXianStartAge?: number;
  daXianEndAge?: number;
  label: string;
}

interface TimeNavProps {
  chart: ZiweiChart;
  view: TimeView;
  activeScope: ZiweiTransitScope;
  targetMoment: ZiweiTargetMoment;
  selectedDaXianIndex: number;
  overlayLayers?: ZiweiTransitLayer[];
  onViewChange: (view: TimeView) => void;
  onScopeChange: (scope: ZiweiTransitScope) => void;
  onTargetMomentChange: (target: ZiweiTargetMoment) => void;
  onDaXianChange: (index: number) => void;
}

/** 由年份计算天干索引 (0-9) */
export function getYearStemIndex(year: number): number {
  return ((year - 4) % 10 + 10) % 10;
}

/** 根据天干索引返回四化映射：starName → SiHua */
export function buildSiHuaOverlay(stemIndex: number): Record<string, string> {
  const stars = SI_HUA_TABLE[stemIndex];
  if (!stars) return {};
  return {
    [stars[0]]: '禄',
    [stars[1]]: '权',
    [stars[2]]: '科',
    [stars[3]]: '忌',
  };
}

export default function TimeNav({
  chart,
  view,
  activeScope,
  targetMoment,
  selectedDaXianIndex,
  overlayLayers = [],
  onViewChange,
  onScopeChange,
  onTargetMomentChange,
  onDaXianChange,
}: TimeNavProps) {
  const selectedDx = chart.daXians[selectedDaXianIndex] ?? chart.daXians[chart.currentDaXianIndex];
  const [yearDraft, setYearDraft] = useState(String(targetMoment.year));

  useEffect(() => {
    setYearDraft(String(targetMoment.year));
  }, [targetMoment.year]);

  const commitYear = (value = yearDraft) => {
    const year = normalizeLiunianYear(value);
    setYearDraft(String(year));
    onTargetMomentChange(normalizeZiweiTargetMoment({ ...targetMoment, year }, targetMoment));
  };

  const changeScope = (scope: ZiweiTransitScope) => {
    onScopeChange(scope);
    if (view !== 'hecan') onViewChange(scope);
  };

  const changeDate = (value: string) => {
    const [year, month, day] = value.split('-').map(Number);
    if (![year, month, day].every(Number.isInteger)) return;
    onTargetMomentChange(normalizeZiweiTargetMoment({ ...targetMoment, year, month, day }, targetMoment));
  };

  const changeTime = (value: string) => {
    const [hour, minute] = value.split(':').map(Number);
    if (![hour, minute].every(Number.isInteger)) return;
    onTargetMomentChange(normalizeZiweiTargetMoment({ ...targetMoment, hour, minute }, targetMoment));
  };

  const getDaXianOverlay = () => {
    const loaded = overlayLayers.find(layer => layer.scope === 'daxian');
    if (loaded) {
      return { key: 'daxian', label: '大限', stemName: loaded.heavenlyStem, overlay: loaded.siHua };
    }
    if (!selectedDx) return null;
    const dxPalace = chart.palaces.find(palace => palace.branch === selectedDx.palaceBranch);
    if (!dxPalace) return null;
    return {
      key: 'daxian',
      label: '大限',
      stemName: STEMS[dxPalace.stem],
      overlay: buildSiHuaOverlay(dxPalace.stem),
    };
  };

  const getScopeOverlay = (scope: ZiweiTransitScope) => {
    if (scope === 'daxian') return getDaXianOverlay();
    const loaded = overlayLayers.find(layer => layer.scope === scope);
    if (loaded) {
      return {
        key: scope,
        label: ZIWEI_SCOPE_META[scope].label,
        stemName: loaded.heavenlyStem,
        overlay: loaded.siHua,
      };
    }
    if (scope !== 'liunian') return null;
    const stemIndex = getYearStemIndex(targetMoment.year);
    return {
      key: scope,
      label: '流年',
      stemName: STEMS[stemIndex],
      overlay: buildSiHuaOverlay(stemIndex),
    };
  };

  const overlayInfos = view === 'mingpan'
    ? []
    : view === 'hecan'
    ? [getDaXianOverlay(), activeScope === 'daxian' ? null : getScopeOverlay(activeScope)].filter(Boolean)
    : [getScopeOverlay(activeScope)].filter(Boolean);
  const modeLabel = ZIWEI_SCOPE_META[activeScope].label;

  return (
    <div className="ziwei-time-control mb-3">
      <div className="ziwei-time-toolbar">
        <div className="ziwei-time-view-switch" role="group" aria-label="选择命盘阅读方式">
          <button
            type="button"
            data-active={view === 'mingpan'}
            aria-pressed={view === 'mingpan'}
            onClick={() => onViewChange('mingpan')}
          >
            <span>本命</span>
            <small>原局</small>
          </button>
          <button
            type="button"
            data-active={view !== 'mingpan' && view !== 'hecan'}
            aria-pressed={view !== 'mingpan' && view !== 'hecan'}
            onClick={() => onViewChange(activeScope)}
          >
            <span>单层</span>
            <small>{modeLabel}</small>
          </button>
          <button
            type="button"
            data-active={view === 'hecan'}
            aria-pressed={view === 'hecan'}
            onClick={() => onViewChange('hecan')}
          >
            <span>合参</span>
            <small>本命 · 限 · {ZIWEI_SCOPE_META[activeScope].marker}</small>
          </button>
        </div>

        <div className="ziwei-time-scope-switch" role="group" aria-label="选择行运层级">
          {(Object.keys(ZIWEI_SCOPE_META) as ZiweiTransitScope[]).map(scope => (
            <button
              key={scope}
              type="button"
              data-active={activeScope === scope && view !== 'mingpan'}
              aria-pressed={activeScope === scope && view !== 'mingpan'}
              onClick={() => changeScope(scope)}
            >
              {ZIWEI_SCOPE_META[scope].label}
            </button>
          ))}
        </div>

        <div className="ziwei-time-targets">
          <label className="ziwei-daxian-field">
            <span>大限</span>
            <select
              aria-label="选择大限"
              value={selectedDaXianIndex}
              onChange={event => onDaXianChange(parseInt(event.target.value, 10))}
            >
              {chart.daXians.map((daXian, index) => (
                <option key={`${daXian.startAge}-${daXian.palaceBranch}`} value={index}>
                  {daXian.startAge}–{daXian.endAge}岁 · {daXian.palaceName}
                </option>
              ))}
            </select>
          </label>

          {activeScope === 'liunian' ? (
            <label className="ziwei-year-field">
              <span>流年</span>
              <div className="ziwei-year-stepper">
                <button type="button" aria-label="上一流年" title="上一流年" onClick={() => commitYear(String(targetMoment.year - 1))}>‹</button>
                <input
                  type="number"
                  min="1900"
                  max="2100"
                  inputMode="numeric"
                  aria-label="流年年份"
                  value={yearDraft}
                  onChange={event => {
                    const value = event.target.value.replace(/\D/g, '').slice(0, 4);
                    setYearDraft(value);
                    if (value.length === 4) commitYear(value);
                  }}
                  onBlur={() => commitYear()}
                  onKeyDown={event => {
                    if (event.key === 'Enter') event.currentTarget.blur();
                  }}
                />
                <button type="button" aria-label="下一流年" title="下一流年" onClick={() => commitYear(String(targetMoment.year + 1))}>›</button>
              </div>
            </label>
          ) : activeScope !== 'daxian' ? (
            <>
              <label className="ziwei-date-field">
                <span>观察日期</span>
                <input
                  type="date"
                  min="1900-01-01"
                  max="2100-12-31"
                  value={formatZiweiTargetDate(targetMoment)}
                  onChange={event => changeDate(event.target.value)}
                />
              </label>
              {(activeScope === 'liuyue' || activeScope === 'liuri' || activeScope === 'liushi') && (
                <label className="ziwei-time-field">
                  <span>北京时间</span>
                  <input
                    type="time"
                    step="60"
                    value={formatZiweiTargetTime(targetMoment)}
                    onChange={event => changeTime(event.target.value)}
                  />
                </label>
              )}
            </>
          ) : (
            <div className="ziwei-target-summary">
              <span>阶段</span>
              <strong>{selectedDx ? `${selectedDx.startAge}–${selectedDx.endAge}岁` : '未生成'}</strong>
            </div>
          )}
        </div>
      </div>

      {overlayInfos.map((overlayInfo, index) => overlayInfo && (
        <motion.div
          key={overlayInfo.key}
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, delay: index * 0.04 }}
          className="ziwei-time-sihua-row"
          data-scope={overlayInfo.key}
        >
          <span>{overlayInfo.label} · {overlayInfo.stemName}干四化：</span>
          {(['禄', '权', '科', '忌'] as const).map(siHua => {
            const starName = Object.keys(overlayInfo.overlay).find(key => overlayInfo.overlay[key] === siHua);
            if (!starName) return null;
            return <strong key={siHua} data-sihua={siHua}>{starName}化{siHua}</strong>;
          })}
        </motion.div>
      ))}
    </div>
  );
}
