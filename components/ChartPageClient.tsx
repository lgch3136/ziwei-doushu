'use client';

import { useEffect, useState, type KeyboardEvent } from 'react';
import Link from 'next/link';
import BirthForm, { type BirthFormState } from '@/components/BirthForm';
import ChartBoard from '@/components/ChartBoard';
import InsightPanel, { type SelectedStarContext } from '@/components/InsightPanel';
import PatternsCard from '@/components/PatternsCard';
import ReferenceSourceCard from '@/components/ReferenceSourceCard';
import ShareModal from '@/components/ShareModal';
import {
  canonicalizeFamousReference,
  famousReferenceToBirthInfo,
  getFamousReference,
  type FamousReference,
} from '@/lib/references';
import type { BirthInfo, ZiweiChart, Palace } from '@/lib/ziwei/types';
import type { TimeView, ZiweiReadingContext } from '@/components/TimeNav';
import { formatBirthFormTime, formToSearchParams, searchParamsToForm, formToBirthInfo } from '@/lib/ziwei/share';
import { useHistory } from '@/lib/ziwei/history';

interface SelectedSiHua {
  starName: string;
  siHua: string;
  view: TimeView;
}

const EMPTY_FORM: BirthFormState = {
  name: '',
  year: '',
  month: '',
  day: '',
  clockHour: '',
  clockMinute: '',
  timePrecision: 'clock',
  unknownTime: false,
  province: '',
  city: '',
  longitude: 120,
  gender: 'male',
};

type EntryMode = 'ziwei' | 'bazi';
type MobileView = 'chart' | 'reading';

interface ChartPageProps {
  searchParams?: Record<string, string | string[] | undefined>;
}

function getSingleParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function toUrlSearchParams(params: Record<string, string | string[] | undefined> | undefined) {
  const next = new URLSearchParams();
  if (!params) return next;
  for (const [key, value] of Object.entries(params)) {
    const single = getSingleParam(value);
    if (single != null) next.set(key, single);
  }
  return next;
}

function isCompleteBirthForm(form: BirthFormState | null): form is BirthFormState {
  if (!form?.year || !form.month || !form.day) return false;
  if (!form.unknownTime && (!form.clockHour || !form.clockMinute)) return false;
  const year = parseInt(form.year, 10);
  const month = parseInt(form.month, 10);
  const day = parseInt(form.day, 10);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

function baziPathFromForm(form: BirthFormState) {
  return `/bazi?${formToSearchParams(form).toString()}`;
}

function referencePath(pathname: '/chart' | '/bazi', reference: FamousReference) {
  return `${pathname}?ref=${encodeURIComponent(reference.id)}&revision=${reference.revision}`;
}

function referenceToForm(reference: FamousReference): BirthFormState {
  const canonical = canonicalizeFamousReference(reference);
  return {
    name: reference.name,
    year: String(canonical.sourceLocal.year),
    month: String(canonical.sourceLocal.month),
    day: String(canonical.sourceLocal.day),
    clockHour: canonical.sourceLocal.hour === undefined ? '' : String(canonical.sourceLocal.hour),
    clockMinute: canonical.sourceLocal.minute === undefined ? '' : String(canonical.sourceLocal.minute),
    timePrecision: reference.birth.precision === 'rounded' ? 'shichen' : 'clock',
    unknownTime: canonical.unknownTime,
    province: '',
    city: reference.birth.place.label,
    longitude: reference.birth.place.longitude,
    gender: reference.gender,
  };
}

function isReferenceForm(reference: FamousReference, form: BirthFormState) {
  const original = referenceToForm(reference);
  return (Object.keys(original) as Array<keyof BirthFormState>)
    .every(key => original[key] === form[key]);
}

function chartPathFromForm(form: BirthFormState | null, mode: EntryMode) {
  const params = form && form.year ? formToSearchParams(form) : new URLSearchParams();
  if (mode === 'bazi') {
    params.set('view', 'bazi');
    if (form?.year) params.set('intent', 'edit');
  }
  const query = params.toString();
  return query ? `/chart?${query}` : '/chart';
}

export default function ChartPage({ searchParams }: ChartPageProps) {
  const initialParams = toUrlSearchParams(searchParams);
  const initialReferenceId = initialParams.get('ref');
  const initialReferenceRevision = parseInt(initialParams.get('revision') ?? '', 10);
  const initialReference = initialReferenceId
    ? getFamousReference(initialReferenceId, Number.isInteger(initialReferenceRevision) ? initialReferenceRevision : undefined)
    : undefined;
  const initialEntryMode: EntryMode = initialParams.get('view') === 'bazi' ? 'bazi' : 'ziwei';
  const initialFormData = initialReference ? null : searchParamsToForm(initialParams);
  const initialForm: BirthFormState | null = initialReference
    ? referenceToForm(initialReference)
    : initialFormData?.year ? { ...EMPTY_FORM, ...initialFormData } : null;
  const [chart, setChart] = useState<ZiweiChart | null>(null);
  const [loading, setLoading] = useState(false);
  const missingInitialReference = Boolean(initialReferenceId && !initialReference);
  const [error, setError] = useState(missingInitialReference
    ? '这条名人命例不存在，或链接对应的资料版本已经更新。'
    : '');
  const [draftForm, setDraftForm] = useState<BirthFormState | null>(initialForm);
  const [savedForm, setSavedForm] = useState<BirthFormState | null>(null);
  const [formKey, setFormKey] = useState(0);
  const [selectedPalace, setSelectedPalace] = useState<Palace | null>(null);
  const [selectedSiHua, setSelectedSiHua] = useState<SelectedSiHua | null>(null);
  const [selectedStar, setSelectedStar] = useState<SelectedStarContext | null>(null);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [entryMode, setEntryMode] = useState<EntryMode>(initialEntryMode);
  const [mobileView, setMobileView] = useState<MobileView>('chart');
  const [ziweiReadingContext, setZiweiReadingContext] = useState<ZiweiReadingContext | null>(null);
  const [activeReference, setActiveReference] = useState<FamousReference | null>(initialReference ?? null);

  const { history, save: saveHistory, remove: removeHistory } = useHistory();

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const nextEntryMode: EntryMode = params.get('view') === 'bazi' ? 'bazi' : 'ziwei';
    const intent = params.get('intent');
    setEntryMode(nextEntryMode);
    if (initialReference) {
      const referenceForm = referenceToForm(initialReference);
      setDraftForm(referenceForm);
      setSavedForm(referenceForm);
      if (nextEntryMode === 'bazi') {
        window.location.replace(referencePath('/bazi', initialReference));
        return;
      }
      handleSubmit(famousReferenceToBirthInfo(initialReference), referenceForm, initialReference);
      return;
    }
    const formData = searchParamsToForm(params);
    if (!formData?.year) return;
    const fullForm: BirthFormState = { ...EMPTY_FORM, ...formData };
    setDraftForm(fullForm);
    if (nextEntryMode === 'bazi') {
      if (intent !== 'edit' && isCompleteBirthForm(fullForm)) {
        window.location.replace(baziPathFromForm(fullForm));
      }
      return;
    }
    if (isCompleteBirthForm(fullForm)) handleSubmit(formToBirthInfo(fullForm), fullForm);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const commitForm = (form: BirthFormState, mode: EntryMode) => {
    setActiveReference(null);
    setDraftForm(form);
    setSavedForm(form);
    saveHistory(form);
    if (typeof window !== 'undefined') {
      if (mode === 'bazi') {
        window.history.replaceState({}, '', baziPathFromForm(form));
      } else {
        const params = formToSearchParams(form);
        const currentParams = new URLSearchParams(window.location.search);
        for (const key of ['zv', 'zs', 'zy', 'zm', 'zd', 'zh', 'zmi', 'zdx']) {
          const value = currentParams.get(key);
          if (value) params.set(key, value);
        }
        window.history.replaceState({}, '', `/chart?${params.toString()}`);
      }
    }
  };

  const handleSubmit = async (info: BirthInfo, sourceForm?: BirthFormState, reference?: FamousReference) => {
    if (entryMode === 'bazi' && sourceForm && isCompleteBirthForm(sourceForm)) {
      if (typeof window !== 'undefined') {
        window.location.href = reference ? referencePath('/bazi', reference) : baziPathFromForm(sourceForm);
      }
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(info),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? '命盘生成失败');
      setChart(data);
      setSelectedPalace(null);
      setSelectedSiHua(null);
      setSelectedStar(null);
      setZiweiReadingContext(null);
      setMobileView('chart');
      setActiveReference(reference ?? null);
      if (sourceForm && reference) {
        setDraftForm(sourceForm);
        setSavedForm(sourceForm);
      } else if (sourceForm) {
        commitForm(sourceForm, 'ziwei');
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : '生成失败，请重试');
    } finally {
      setLoading(false);
    }
  };

  const handleFormSave = (form: BirthFormState) => {
    setDraftForm(form);
    if (activeReference && !isReferenceForm(activeReference, form)) {
      setActiveReference(null);
    }
  };

  const handleLoadHistory = (form: BirthFormState) => {
    setDraftForm(form);
    const params = formToSearchParams(form);
    if (entryMode === 'bazi' && typeof window !== 'undefined') {
      window.location.href = `/bazi?${params.toString()}`;
      return;
    }
    if (typeof window !== 'undefined') {
      window.history.replaceState({}, '', `/chart?${params.toString()}`);
    }
    handleSubmit(formToBirthInfo(form), form);
  };

  const handleReset = () => {
    setChart(null);
    setError('');
    setSelectedPalace(null);
    setSelectedSiHua(null);
    setSelectedStar(null);
    setZiweiReadingContext(null);
    setMobileView('chart');
    setDraftForm(null);
    setSavedForm(null);
    setActiveReference(null);
    setFormKey(k => k + 1);
    if (typeof window !== 'undefined') window.history.replaceState({}, '', chartPathFromForm(null, entryMode));
  };

  const handleEntryModeChange = (nextMode: EntryMode) => {
    setEntryMode(nextMode);
    if (typeof window !== 'undefined') {
      window.history.replaceState({}, '', chartPathFromForm(draftForm ?? savedForm, nextMode));
    }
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
      document.getElementById(`chart-mobile-${nextView}-tab`)?.focus();
    });
  };

  const openMobileReading = () => {
    setMobileView('reading');
    if (typeof window !== 'undefined' && window.matchMedia('(max-width: 1100px)').matches) {
      requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
    }
  };

  const shareUrl = savedForm
    ? (() => {
        const params = activeReference
          ? new URLSearchParams({ ref: activeReference.id, revision: String(activeReference.revision) })
          : formToSearchParams(savedForm);
        if (ziweiReadingContext && ziweiReadingContext.view !== 'mingpan') {
          params.set('zv', ziweiReadingContext.view);
          params.set('zs', ziweiReadingContext.activeScope);
          params.set('zdx', String(ziweiReadingContext.selectedDaXianIndex));
          if (ziweiReadingContext.activeScope !== 'daxian') {
            params.set('zy', String(ziweiReadingContext.liunianYear));
          }
          if (ziweiReadingContext.activeScope === 'liuyue'
            || ziweiReadingContext.activeScope === 'liuri'
            || ziweiReadingContext.activeScope === 'liushi') {
            params.set('zm', String(ziweiReadingContext.targetMonth));
            params.set('zd', String(ziweiReadingContext.targetDay));
          }
          if (ziweiReadingContext.activeScope === 'liuri' || ziweiReadingContext.activeScope === 'liushi') {
            params.set('zh', String(ziweiReadingContext.targetHour));
            params.set('zmi', String(ziweiReadingContext.targetMinute));
          }
        }
        return `${typeof window !== 'undefined' ? window.location.origin : ''}/chart?${params.toString()}`;
      })()
    : '';
  const baziUrl = activeReference
    ? referencePath('/bazi', activeReference)
    : savedForm && isCompleteBirthForm(savedForm) ? baziPathFromForm(savedForm) : '';
  const entryCopy = entryMode === 'bazi'
    ? {
        kicker: '排盘入口 · 八字四柱 · 大运流年',
        title: '排八字，看四柱岁运',
        desc: '出生信息只填一次。提交后直接进入八字盘面，页面会保留日主、十神、藏干、五行气势和大运流年。',
        submit: '生成八字 · 看四柱岁运',
        loading: '八字入口整理中…',
      }
    : {
        kicker: '排盘入口 · 经度校正 · 十二宫 · 四化',
        title: '起紫微命盘',
        desc: '出生信息只填一次。生成后可在紫微命盘与八字四柱之间切换，不需要重复录入。',
        submit: '生成紫微命盘',
        loading: '紫微起盘中…',
      };

  return (
    <main className="chart-shell">
      <header className="chart-header">
        <Link href="/" className="chart-back">‹ 首页</Link>
        <span>排盘入口</span>
        <div className="chart-header-actions">
          {baziUrl && (
            <Link href={baziUrl}>看八字</Link>
          )}
          {chart && savedForm && (
            <button type="button" onClick={() => setShareModalOpen(true)}>分享</button>
          )}
          {chart && (
            <button type="button" onClick={() => window.print()}>打印 / PDF</button>
          )}
        </div>
      </header>

      {!chart ? (
        <section className="chart-form-stage">
          <div className="chart-form-copy">
            <span>{entryCopy.kicker}</span>
            <h1>{entryCopy.title}</h1>
            <p>{entryCopy.desc}</p>
            <div className="chart-entry-switch" aria-label="选择看盘方式">
              <button
                type="button"
                data-active={entryMode === 'ziwei'}
                aria-pressed={entryMode === 'ziwei'}
                onClick={() => handleEntryModeChange('ziwei')}
              >
                紫微命盘
              </button>
              <button
                type="button"
                data-active={entryMode === 'bazi'}
                aria-pressed={entryMode === 'bazi'}
                onClick={() => handleEntryModeChange('bazi')}
              >
                八字四柱
              </button>
            </div>
          </div>

          <div className="chart-form-card">
            <BirthForm
              key={formKey}
              onSubmit={(_info, currentForm) => handleSubmit(
                activeReference && isReferenceForm(activeReference, currentForm)
                  ? famousReferenceToBirthInfo(activeReference)
                  : formToBirthInfo(currentForm),
                currentForm,
                activeReference && isReferenceForm(activeReference, currentForm) ? activeReference : undefined,
              )}
              loading={loading}
              initialData={draftForm ?? savedForm ?? undefined}
              onFormSave={handleFormSave}
              submitLabel={entryCopy.submit}
              loadingLabel={entryCopy.loading}
              timeBasisLabel={activeReference ? '出生地民用时间' : '北京时间'}
              standardMeridian={activeReference?.birth.recordedUtcOffsetMinutes === undefined
                ? 120
                : activeReference.birth.recordedUtcOffsetMinutes / 4}
            />

            {baziUrl && entryMode === 'ziwei' && (
              <div className="chart-route-actions">
                <span>这份生辰也可以直接用于八字四柱。</span>
                <Link href={baziUrl}>转到八字盘面</Link>
              </div>
            )}

            {error && (
              <div className="chart-error">
                <span>{error}</span>
                {missingInitialReference && <Link href="/references">返回名人命例库</Link>}
              </div>
            )}

            {history.length > 0 && (
              <div className="chart-history">
                <div className="chart-history-title">历史命盘</div>
                {history.map(entry => (
                  <div key={entry.id} className="chart-history-row">
                    <button className="chart-history-load" type="button" onClick={() => handleLoadHistory(entry.form)}>
                      <span>{entry.label}</span>
                    </button>
                    <button
                      className="chart-history-remove"
                      type="button"
                      onClick={() => removeHistory(entry.id)}
                      aria-label={`删除历史命盘：${entry.label}`}
                      title="删除历史命盘"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      ) : (
        <section className="chart-page-root" data-mobile-view={mobileView}>
          <div className="chart-mobile-view-switch" role="tablist" aria-label="切换紫微工作区视图">
            <button
              id="chart-mobile-chart-tab"
              type="button"
              role="tab"
              aria-selected={mobileView === 'chart'}
              aria-controls="chart-mobile-chart-panel"
              tabIndex={mobileView === 'chart' ? 0 : -1}
              data-view="chart"
              data-active={mobileView === 'chart'}
              onClick={() => setMobileView('chart')}
              onKeyDown={event => handleMobileViewKeyDown(event, 'chart')}
            >
              命盘
            </button>
            <button
              id="chart-mobile-reading-tab"
              type="button"
              role="tab"
              aria-selected={mobileView === 'reading'}
              aria-controls="chart-mobile-reading-panel"
              tabIndex={mobileView === 'reading' ? 0 : -1}
              data-view="reading"
              data-active={mobileView === 'reading'}
              onClick={() => setMobileView('reading')}
              onKeyDown={event => handleMobileViewKeyDown(event, 'reading')}
            >
              解读
            </button>
          </div>

          <div className="chart-workspace" data-mobile-view={mobileView}>
            <div
              id="chart-mobile-chart-panel"
              className="chart-workspace-left"
              role="tabpanel"
              aria-labelledby="chart-mobile-chart-tab"
              data-mobile-panel="chart"
              data-mobile-active={mobileView === 'chart'}
            >
              <ChartBoard
                chart={chart}
                onTimeContextChange={setZiweiReadingContext}
                onPalaceSelect={palace => {
                  setSelectedPalace(palace);
                  setSelectedSiHua(null);
                  setSelectedStar(null);
                  if (palace) openMobileReading();
                }}
                onStarSelect={(star, palace) => {
                  setSelectedStar({ star, palace });
                  setSelectedPalace(null);
                  setSelectedSiHua(null);
                  openMobileReading();
                }}
                onSiHuaClick={(starName, siHua, view) => {
                  setSelectedSiHua({ starName, siHua, view });
                  setSelectedPalace(null);
                  setSelectedStar(null);
                  openMobileReading();
                }}
              />
              <div className="chart-reset-row">
                <button type="button" onClick={handleReset}>重新起盘</button>
                {baziUrl && <Link href={baziUrl}>查看八字</Link>}
              </div>
            </div>

            <aside
              id="chart-mobile-reading-panel"
              className="chart-workspace-right"
              role="tabpanel"
              aria-labelledby="chart-mobile-reading-tab"
              data-mobile-panel="reading"
              data-mobile-active={mobileView === 'reading'}
            >
              <div className="chart-side-summary">
                {activeReference && <ReferenceSourceCard reference={activeReference} />}
                <PatternsCard chart={chart} />
              </div>

              <div className="chart-insight-pane">
                <InsightPanel
                  chart={chart}
                  readingContext={ziweiReadingContext}
                  selectedPalace={selectedPalace}
                  selectedSiHua={selectedSiHua}
                  selectedStar={selectedStar}
                />
              </div>
            </aside>
          </div>
        </section>
      )}

      {savedForm && (
        <ShareModal
          open={shareModalOpen}
          onClose={() => setShareModalOpen(false)}
          shareUrl={shareUrl}
          chart={chart}
          birth={{
            year: savedForm.year,
            month: savedForm.month,
            day: savedForm.day,
            hour: savedForm.clockHour,
            minute: savedForm.clockMinute,
            unknownTime: savedForm.unknownTime,
            timeLabel: savedForm.timePrecision === 'shichen' ? formatBirthFormTime(savedForm) : undefined,
            gender: savedForm.gender,
            city: savedForm.city || undefined,
          }}
        />
      )}
    </main>
  );
}
