'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import BirthForm, { type BirthFormState } from '@/components/BirthForm';
import type { BirthInfo } from '@/lib/ziwei/types';
import { formToBirthInfo } from '@/lib/ziwei/share';
import { getFamousReference } from '@/lib/references';
import type { BaziSimilarityMode } from '@/lib/references/bazi-similarity';
import type { BaziReferenceSearchResponse } from '@/lib/references/search-types';

const MODE_OPTIONS: Array<{
  id: BaziSimilarityMode;
  label: string;
  note: string;
}> = [
  { id: 'overall', label: '综合结构', note: '综合比较柱位、月令本气、十神落位与五行分布' },
  { id: 'day-master', label: '同日主', note: '先限定相同日干，再比较其余结构' },
  { id: 'day-pillar', label: '同日柱', note: '先限定相同日柱，再比较月令与其余柱位' },
  { id: 'month-branch', label: '同月令', note: '先限定相同月支，再比较日主与其余结构' },
];

const PRECISION_LABELS = {
  minute: '分钟记录',
  hour: '小时记录',
  rounded: '约时',
  range: '时间范围',
  shichen: '仅知时辰',
  unknown: '时辰未知',
} as const;

const LEVEL_LABELS = {
  high: '结构较近',
  moderate: '可作对照',
  limited: '接近有限',
} as const;

interface BaziReferenceSearchProps {
  initialForm?: BirthFormState | null;
  initialMode?: BaziSimilarityMode;
}

export default function BaziReferenceSearch({
  initialForm = null,
  initialMode = 'overall',
}: BaziReferenceSearchProps) {
  const [mode, setMode] = useState<BaziSimilarityMode>(initialMode);
  const [lastBirthInfo, setLastBirthInfo] = useState<BirthInfo | null>(null);
  const [result, setResult] = useState<BaziReferenceSearchResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const resultHeadingRef = useRef<HTMLHeadingElement>(null);
  const autoSearchRef = useRef(false);
  const requestIdRef = useRef(0);

  const search = async (birthInfo: BirthInfo, nextMode: BaziSimilarityMode, moveFocus = true) => {
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;
    setLastBirthInfo(birthInfo);
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/references/bazi-search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...birthInfo, mode: nextMode }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? '命例检索暂时不可用');
      if (requestId !== requestIdRef.current) return;
      setResult(data as BaziReferenceSearchResponse);
      if (moveFocus) {
        requestAnimationFrame(() => {
          resultHeadingRef.current?.focus({ preventScroll: true });
          resultHeadingRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
      }
    } catch (cause) {
      if (requestId !== requestIdRef.current) return;
      setError(cause instanceof Error ? cause.message : '命例检索暂时不可用');
    } finally {
      if (requestId === requestIdRef.current) setLoading(false);
    }
  };

  useEffect(() => {
    if (!initialForm || autoSearchRef.current) return;
    autoSearchRef.current = true;
    void search(formToBirthInfo(initialForm), initialMode, false);
  // Initial URL data is intentionally searched once when the tool opens.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleModeChange = (nextMode: BaziSimilarityMode) => {
    setMode(nextMode);
    if (lastBirthInfo) void search(lastBirthInfo, nextMode, false);
  };

  const qualifiedCount = result?.matches.filter(match => match.level !== 'limited').length ?? 0;
  const visibleMatches = result
    ? qualifiedCount > 0
      ? result.matches.filter(match => match.level !== 'limited')
      : result.matches.slice(0, 3)
    : [];

  return (
    <div className="reference-finder">
      <section className="reference-finder-intro" aria-labelledby="reference-finder-title">
        <div>
          <span>结构检索</span>
          <h2 id="reference-finder-title">输入生辰，寻找可对照命例</h2>
          <p>出生资料只在本机玄枢中用于排盘和匹配，不会送给外部问答模型。</p>
        </div>
        <div className="reference-match-modes" role="group" aria-label="选择命例匹配方式">
          {MODE_OPTIONS.map(option => (
            <button
              key={option.id}
              type="button"
              data-active={mode === option.id}
              aria-pressed={mode === option.id}
              title={option.note}
              onClick={() => handleModeChange(option.id)}
            >
              {option.label}
            </button>
          ))}
        </div>
        <p className="reference-mode-note">{MODE_OPTIONS.find(option => option.id === mode)?.note}</p>
      </section>

      <div className="reference-finder-layout">
        <div className="reference-finder-form">
          <BirthForm
            initialData={initialForm ?? undefined}
            loading={loading}
            submitLabel="查找可对照命例"
            loadingLabel="正在比较命例…"
            onSubmit={birthInfo => { void search(birthInfo, mode); }}
          />
        </div>

        <section className="reference-finder-results" aria-busy={loading}>
          {!result && !loading && !error && (
            <div className="reference-finder-empty">
              <strong>等待输入生辰</strong>
              <p>检索后会并排显示你的柱位与候选命例，并列出共同点、主要差异和资料精度。</p>
            </div>
          )}
          {loading && (
            <div className="reference-finder-loading" role="status" aria-live="polite">
              <span aria-hidden="true" />
              <strong>正在按当前口径比较命例</strong>
              <p>先核对可比柱数，再整理结构共同点与差异。</p>
            </div>
          )}
          {error && (
            <div className="reference-finder-error" role="alert">
              <strong>暂时没有完成检索</strong>
              <p>{error}</p>
              {lastBirthInfo && <button type="button" onClick={() => { void search(lastBirthInfo, mode); }}>重新查找</button>}
            </div>
          )}
          {result && !loading && (
            <div className="reference-search-report">
              <header className="reference-search-summary">
                <div>
                  <span>本次对照</span>
                  <h2 ref={resultHeadingRef} tabIndex={-1}>命例结构比较</h2>
                  <p>
                    库内可比较 {result.coverage.total} 例，其中四柱 {result.coverage.fourPillars} 例、
                    三柱暂比 {result.coverage.threePillars} 例。
                  </p>
                </div>
                <div className="reference-target-pills" aria-label="当前命盘摘要">
                  {result.target.pillars.slice(0, result.target.unknownTime ? 3 : 4).map(pillar => (
                    <span key={pillar.key}><small>{pillar.label}</small><strong>{pillar.ganZhi}</strong></span>
                  ))}
                </div>
              </header>

              {qualifiedCount === 0 && (
                <div className="reference-no-close-match">
                  <strong>当前库中没有足够接近的命例</strong>
                  <p>下面仍列出库内最近项供核对，但应视为局部结构对照，而不是真正的相似命盘。</p>
                </div>
              )}

              <div className="reference-match-list">
                {visibleMatches.map(match => {
                  const reference = getFamousReference(match.referenceId, match.referenceRevision);
                  if (!reference) return null;
                  const targetPillars = result.target.pillars.slice(0, match.scope === 'four-pillars' ? 4 : 3);
                  return (
                    <article key={`${match.referenceId}-${match.referenceRevision}`} className="reference-match-card" data-level={match.level}>
                      <header>
                        <div>
                          <span>{LEVEL_LABELS[match.level]} · {match.scope === 'four-pillars' ? '四柱可比' : '三柱暂比'}</span>
                          <h3>{reference.name}</h3>
                          <p>{reference.description} · {reference.birth.place.label}</p>
                        </div>
                        <em>{PRECISION_LABELS[reference.birth.precision]}</em>
                      </header>

                      <div className="reference-pillar-compare" data-columns={targetPillars.length} role="table" aria-label={`当前命盘与${reference.name}的柱位对照`}>
                        <div role="row" className="reference-pillar-labels">
                          <span role="columnheader">命例</span>
                          {targetPillars.map(pillar => <span role="columnheader" key={pillar.key}>{pillar.label}</span>)}
                        </div>
                        <div role="row">
                          <strong role="rowheader">当前</strong>
                          {targetPillars.map(pillar => (
                            <span role="cell" key={pillar.key}><b>{pillar.ganZhi}</b><small>{pillar.tenGodStem} · {pillar.tenGodBranch}</small></span>
                          ))}
                        </div>
                        <div role="row">
                          <strong role="rowheader">{reference.name}</strong>
                          {match.candidatePillars.map(pillar => (
                            <span role="cell" key={pillar.key}><b>{pillar.ganZhi}</b><small>{pillar.tenGodStem} · {pillar.tenGodBranch}</small></span>
                          ))}
                        </div>
                      </div>

                      <div className="reference-match-evidence">
                        <div>
                          <strong>共同点</strong>
                          <ul>{match.reasons.map(reason => <li key={reason}>{reason}</li>)}</ul>
                        </div>
                        <div>
                          <strong>主要差异</strong>
                          <ul>{match.differences.map(item => <li key={item}>{item}</li>)}</ul>
                        </div>
                      </div>

                      <dl className="reference-match-metrics">
                        <div><dt>柱位</dt><dd>{match.breakdown.pillarFit}</dd></div>
                        <div><dt>五行</dt><dd>{match.breakdown.elementFit}</dd></div>
                        <div><dt>十神</dt><dd>{match.breakdown.tenGodFit}</dd></div>
                        <div><dt>月令本气</dt><dd>{match.breakdown.monthCommandMatch ? '同' : '异'}</dd></div>
                      </dl>
                      {match.warning && <p className="reference-match-warning">{match.warning}</p>}
                      <footer>
                        <a href={reference.evidence[0].url} target="_blank" rel="noreferrer">核对出生资料来源</a>
                        <div>
                          <Link href={`/chart?ref=${encodeURIComponent(reference.id)}&revision=${reference.revision}`}>看紫微</Link>
                          <Link href={`/bazi?ref=${encodeURIComponent(reference.id)}&revision=${reference.revision}`}>看八字</Link>
                        </div>
                      </footer>
                    </article>
                  );
                })}
                {visibleMatches.length === 0 && (
                  <div className="reference-finder-empty">
                    <strong>当前限定下没有候选命例</strong>
                    <p>可改用“综合结构”，或切换为同日主、同日柱、同月令的其他口径。</p>
                  </div>
                )}
              </div>
              <p className="reference-score-note">柱位、五行和十神数值只用于当前小型命例库内排序，不是概率、置信度，也不代表人生经历相同。</p>
            </div>
          )}
          <p className="sr-only" role="status" aria-live="polite">
            {loading ? '正在查找命例' : result ? `显示 ${visibleMatches.length} 条候选命例` : error}
          </p>
        </section>
      </div>
    </div>
  );
}
