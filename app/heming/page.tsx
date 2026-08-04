'use client';
import { useState, useCallback, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import BirthForm, { type BirthFormState } from '@/components/BirthForm';
import { formToBirthInfo } from '@/lib/ziwei/share';
import {
  AI_PROVIDER_CHOICES,
  getAiProviderLabel,
  type AiProviderChoice,
} from '@/lib/ai/provider-options';
import { readStoredAiProviderChoice, writeStoredAiProviderChoice } from '@/lib/ai/provider-storage';
import { getAiResponseErrorMessage } from '@/lib/ai/client-errors';
import { readTextEventStream, shouldFlushAssistantText } from '@/lib/ai/sse-client';
import type { BirthInfo, ZiweiChart } from '@/lib/ziwei/types';
import { MAX_BIRTH_YEAR, MIN_BIRTH_YEAR } from '@/lib/shared/date-limits';
import { useHistory } from '@/lib/ziwei/history';

// ─── AiContent 渲染器（与 InsightPanel 一致）────────────────
function AiContent({ text, streaming }: { text: string; streaming?: boolean }) {
  const lines = text.split('\n');
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
      {lines.map((line, i) => {
        const sectionMatch = line.match(/^\*\*【(.+?)】\*\*$/);
        if (sectionMatch) {
          return (
            <div key={i} style={{ paddingTop: i === 0 ? 0 : '14px', paddingBottom: '4px' }}>
              <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--ac)', letterSpacing: '0.04em' }}>
                【{sectionMatch[1]}】
              </span>
            </div>
          );
        }
        if (line.trim() === '') return <div key={i} style={{ height: '4px' }} />;
        const parts = line.split(/\*\*(.+?)\*\*/);
        return (
          <div key={i} style={{ fontSize: '13px', lineHeight: 1.75, color: 'var(--tx-2)' }}>
            {parts.map((part, j) =>
              j % 2 === 0
                ? part
                : <strong key={j} style={{ fontWeight: 500, color: 'var(--tx-0)' }}>{part}</strong>
            )}
          </div>
        );
      })}
      {streaming && (
        <span style={{
          display: 'inline-block', width: '7px', height: '13px',
          background: 'var(--ac)', opacity: 0.5, borderRadius: '2px',
          animation: 'pulse 1s ease-in-out infinite',
          verticalAlign: 'middle', marginLeft: '2px',
        }} />
      )}
    </div>
  );
}

function isValidDate(y: number, m: number, d: number) {
  if (!y || !m || !d) return false;
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
}

function getFormSignature(form: BirthFormState | null) {
  if (!form) return '';
  return [
    form.name.trim(),
    form.year,
    form.month,
    form.day,
    form.unknownTime ? 'unknown' : `${form.clockHour}:${form.clockMinute}`,
    form.timePrecision ?? 'clock',
    form.province,
    form.city,
    form.longitude,
    form.gender,
  ].join('|');
}

function isFormReady(f: BirthFormState | null): f is BirthFormState {
  if (!f?.year || !f.month || !f.day || !f.gender) return false;
  const y = parseInt(f.year, 10);
  const m = parseInt(f.month, 10);
  const d = parseInt(f.day, 10);
  if (y < MIN_BIRTH_YEAR || y > MAX_BIRTH_YEAR || !isValidDate(y, m, d)) return false;
  return f.unknownTime || (f.clockHour !== '' && f.clockMinute !== '');
}

export default function HemingPage() {
  const router = useRouter();

  // ─── 双方命盘状态 ─────────────────────────────────────────
  const [chartA, setChartA] = useState<ZiweiChart | null>(null);
  const [chartB, setChartB] = useState<ZiweiChart | null>(null);
  // 双方表单状态由 BirthForm onFormSave 同步到此处，统一按钮触发起盘
  const [formA, setFormA] = useState<BirthFormState | null>(null);
  const [formB, setFormB] = useState<BirthFormState | null>(null);
  const [initialFormA, setInitialFormA] = useState<BirthFormState | null>(null);
  const [initialFormB, setInitialFormB] = useState<BirthFormState | null>(null);
  const [formKeyA, setFormKeyA] = useState(0);
  const [formKeyB, setFormKeyB] = useState(0);
  const chartAKeyRef = useRef('');
  const chartBKeyRef = useRef('');
  const { history, save: saveHistory } = useHistory();

  // ─── AI 合盘分析状态 ─────────────────────────────────────
  const [analysis, setAnalysis] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [question, setQuestion] = useState('');
  const [analysisError, setAnalysisError] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [selectedProvider, setSelectedProvider] = useState<AiProviderChoice>('codex');
  const [activePerson, setActivePerson] = useState<'a' | 'b'>('a');
  const [validationSignalA, setValidationSignalA] = useState(0);
  const [validationSignalB, setValidationSignalB] = useState(0);
  const analysisRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSelectedProvider(readStoredAiProviderChoice());
  }, []);

  const handleProviderChange = (provider: AiProviderChoice) => {
    if (analyzing) return;
    setSelectedProvider(provider);
    writeStoredAiProviderChoice(provider);
  };

  const handleSaveA = (form: BirthFormState) => {
    const nextKey = getFormSignature(form);
    setFormA(form);
    if (chartAKeyRef.current && chartAKeyRef.current !== nextKey) {
      chartAKeyRef.current = '';
      setChartA(null);
      setAnalysis('');
      setAnalysisError('');
    }
  };

  const handleSaveB = (form: BirthFormState) => {
    const nextKey = getFormSignature(form);
    setFormB(form);
    if (chartBKeyRef.current && chartBKeyRef.current !== nextKey) {
      chartBKeyRef.current = '';
      setChartB(null);
      setAnalysis('');
      setAnalysisError('');
    }
  };

  const loadRecentForm = (person: 'a' | 'b', form: BirthFormState) => {
    if (person === 'a') {
      setInitialFormA(form);
      setFormA(form);
      setFormKeyA(value => value + 1);
      chartAKeyRef.current = '';
      setChartA(null);
    } else {
      setInitialFormB(form);
      setFormB(form);
      setFormKeyB(value => value + 1);
      chartBKeyRef.current = '';
      setChartB(null);
    }
    setAnalysis('');
    setAnalysisError('');
    setFormError(null);
  };

  const recentFormPicker = (person: 'a' | 'b') => history.length > 0 && (
    <div className="heming-recent-forms" aria-label={`${person === 'a' ? '甲方' : '乙方'}最近生辰`}>
      <span>从最近命盘填入</span>
      <div>
        {history.slice(0, 4).map(entry => (
          <button
            key={`${person}-${entry.id}`}
            type="button"
            onClick={() => loadRecentForm(person, entry.form)}
            title={entry.label}
          >
            {entry.form.name.trim() || `${entry.form.year}.${entry.form.month}.${entry.form.day}`}
          </button>
        ))}
      </div>
    </div>
  );

  // ─── 起盘（单次调用，返回 chart 给统一流程使用）──────────
  const generateChart = useCallback(async (info: BirthInfo): Promise<ZiweiChart | null> => {
    try {
      const res = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(info),
      });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  }, []);

  // ─── 统一入口：起盘 + 合盘分析 ─────────────────────────────
  const runAnalysis = useCallback(async (q?: string) => {
    setFormError(null);
    if (!isFormReady(formA) || !isFormReady(formB)) {
      const missingPerson = !isFormReady(formA) ? 'a' : 'b';
      setActivePerson(missingPerson);
      setFormError(`请先补全${missingPerson === 'a' ? '甲方' : '乙方'}的出生日期与时间`);
      if (missingPerson === 'a') setValidationSignalA(value => value + 1);
      else setValidationSignalB(value => value + 1);
      return;
    }
    setAnalyzing(true);
    setAnalysis('');
    setAnalysisError('');

    try {
      // 并行起两张盘（如果还没起）
      const formAKey = getFormSignature(formA);
      const formBKey = getFormSignature(formB);
      let cA = chartAKeyRef.current === formAKey ? chartA : null;
      let cB = chartBKeyRef.current === formBKey ? chartB : null;
      const [newA, newB] = await Promise.all([
        cA ? Promise.resolve(cA) : generateChart(formToBirthInfo(formA!)),
        cB ? Promise.resolve(cB) : generateChart(formToBirthInfo(formB!)),
      ]);
      cA = newA;
      cB = newB;
      if (!cA || !cB) {
        setAnalysisError('双方命盘暂时没有生成，请检查出生资料后重试。');
        setAnalyzing(false);
        return;
      }
      chartAKeyRef.current = formAKey;
      chartBKeyRef.current = formBKey;
      setChartA(cA);
      setChartB(cB);
      saveHistory(formA);
      saveHistory(formB);

      const res = await fetch('/api/heming', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          birthInfoA: cA.birthInfo,
          birthInfoB: cB.birthInfo,
          provider: selectedProvider,
          question: q ?? undefined,
        }),
      });
      if (!res.ok) throw new Error(getAiResponseErrorMessage(res, '本次合盘分析没有完成，请稍后重试。'));
      if (!res.body) throw new Error('没有收到可读的合盘内容，请稍后重试。');

      let text = '';
      let displayedText = '';
      const flushText = (force = false) => {
        if (!shouldFlushAssistantText(text, displayedText, force)) return;
        displayedText = text;
        setAnalysis(displayedText);
      };

      await readTextEventStream(res.body, delta => {
        text += delta;
        flushText();
      });
      flushText(true);
      // scroll to analysis
      setTimeout(() => analysisRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 100);
    } catch (error) {
      setAnalysisError(error instanceof Error ? error.message : '本次合盘分析没有完成，请稍后重试。');
    } finally {
      setAnalyzing(false);
    }
  }, [chartA, chartB, formA, formB, generateChart, saveHistory, selectedProvider]);

  const cardStyle = {
    background: 'color-mix(in srgb, var(--bg-card) 88%, transparent)',
    border: '1px solid var(--bdr-med)',
    borderRadius: '8px',
    padding: '24px',
    boxShadow: 'var(--sh-md)',
  };

  const labelStyle = {
    fontSize: '11px', letterSpacing: 0, color: 'var(--ac)', opacity: 0.8,
    marginBottom: '16px', display: 'block',
  };

  return (
    <main className="mystic-page" style={{ minHeight: '100vh' }}>
      {/* 顶栏 */}
      <header style={{
        position: 'sticky', top: 0, zIndex: 50,
        background: 'color-mix(in srgb, var(--bg-0) 88%, transparent)',
        backdropFilter: 'blur(20px)', WebkitBackdropFilter: 'blur(20px)',
        borderBottom: '1px solid var(--bdr)',
        display: 'flex', alignItems: 'center', padding: '0 24px', height: '52px', gap: '16px',
      }}>
        <button
          onClick={() => router.push('/')}
          style={{
            display: 'flex', alignItems: 'center', gap: '4px', fontSize: '13px',
            color: 'var(--tx-3)', background: 'none', border: 'none', cursor: 'pointer',
          }}
        >
          <span style={{ fontSize: '16px' }}>‹</span>
          <span>返回</span>
        </button>
        <div style={{ width: '1px', height: '20px', background: 'var(--bdr-med)' }} />
        <span style={{ fontSize: '12px', color: 'var(--ac)', letterSpacing: '0.2em' }}>合盘分析</span>
        <div style={{ flex: 1 }} />
        <span style={{ fontSize: '11px', color: 'var(--tx-3)' }}>感情 · 合伙 · 亲缘 · 协作</span>
      </header>

      {/* 主体 */}
      <div style={{ maxWidth: '1100px', margin: '0 auto', padding: '32px 24px 80px' }}>

        {/* 标题 */}
        <div style={{ textAlign: 'center', marginBottom: '36px' }}>
          <div style={{ fontSize: '28px', color: 'var(--ac)', opacity: 0.22, marginBottom: '12px' }}>玄</div>
          <h1 style={{ fontSize: '22px', fontWeight: 600, letterSpacing: '0.15em', color: 'var(--tx-0)', marginBottom: '8px' }}>
            紫微合盘
          </h1>
          <p style={{ fontSize: '13px', color: 'var(--tx-3)', lineHeight: 1.6 }}>
            输入两个人的出生信息，玄枢会对照双方命宫、夫妻宫、福德宫与迁移宫，整理关系中的互补、张力与相处提醒。
          </p>
        </div>

        {/* 双栏表单 */}
        <div className="heming-person-switch" role="group" aria-label="选择录入对象">
          <button type="button" aria-pressed={activePerson === 'a'} data-active={activePerson === 'a'} data-complete={isFormReady(formA)} onClick={() => setActivePerson('a')}>甲方资料{isFormReady(formA) ? ' · 已完成' : ''}</button>
          <button type="button" aria-pressed={activePerson === 'b'} data-active={activePerson === 'b'} data-complete={isFormReady(formB)} onClick={() => setActivePerson('b')}>乙方资料{isFormReady(formB) ? ' · 已完成' : ''}</button>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px', marginBottom: '24px' }}
          className="heming-grid">
          {/* 甲方 */}
          <section className="heming-person" data-mobile-active={activePerson === 'a'}>
            <span style={labelStyle}>甲方资料</span>
              {recentFormPicker('a')}
              <BirthForm
                key={`a-${formKeyA}`}
                hideSubmit
                initialData={initialFormA ?? undefined}
                onSubmit={() => {}}
                onFormSave={handleSaveA}
                validationSignal={validationSignalA}
              />
              <button type="button" className="heming-mobile-next" onClick={() => {
                setActivePerson('b');
                requestAnimationFrame(() => document.querySelector('.heming-person-switch')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
              }}>
                下一步：填写乙方
              </button>
          </section>

          {/* 乙方 */}
          <section className="heming-person" data-mobile-active={activePerson === 'b'}>
            <span style={labelStyle}>乙方资料</span>
              {recentFormPicker('b')}
              <BirthForm
                key={`b-${formKeyB}`}
                hideSubmit
                initialData={initialFormB ?? undefined}
                onSubmit={() => {}}
                onFormSave={handleSaveB}
                validationSignal={validationSignalB}
              />
              <div className="heming-mobile-next-row">
                <button type="button" onClick={() => setActivePerson('a')}>返回甲方</button>
                <button type="button" onClick={() => analysisRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
                  {isFormReady(formA) && isFormReady(formB) ? '双方完成，继续分析' : '继续到分析区'}
                </button>
              </div>
          </section>
        </div>

        {/* ═══ 大合盘分析框（视觉中心，始终显示）════════════════ */}
        <div ref={analysisRef} style={{
          ...cardStyle,
          minHeight: '320px',
          padding: '32px',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: (!analysis && !analyzing) ? 'center' : 'flex-start',
        }}>
          {/* 区块标题 */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: (analysis || analyzing) ? '20px' : '24px' }}>
            <span style={{ color: 'var(--ac)', opacity: 0.6 }}>玄</span>
            <span style={{ fontSize: '11px', letterSpacing: '0.3em', color: 'var(--tx-3)' }}>合盘分析 · HEMING</span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', marginBottom: '18px', flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontSize: '11px', color: 'var(--tx-3)', letterSpacing: '0.16em' }}>解读方式</div>
              <div style={{ fontSize: '12px', color: 'var(--tx-2)', marginTop: '2px' }}>
                当前使用 {getAiProviderLabel(selectedProvider)}
              </div>
              <div className="heming-ai-privacy">外部模型仅接收双方脱敏盘面摘要与提问，不发送姓名、出生日期和地点。</div>
            </div>
            <div className="ai-provider-switch" aria-label="选择合盘解读模型">
              {AI_PROVIDER_CHOICES.map(choice => (
                <button
                  key={choice.id}
                  type="button"
                  data-active={selectedProvider === choice.id}
                  onClick={() => handleProviderChange(choice.id)}
                  disabled={analyzing}
                  title={choice.hint}
                >
                  <strong>{choice.shortLabel}</strong>
                  <span>{choice.hint}</span>
                </button>
              ))}
            </div>
          </div>

          {/* 状态分支 */}
          {!analysis && !analyzing && (
            <div style={{ textAlign: 'center', padding: '32px 0' }}>
              <div style={{ fontSize: '13px', color: 'var(--tx-3)', marginBottom: '24px', lineHeight: 1.7 }}>
                填好双方出生信息后，点击下方按钮。<br />
                玄枢会对照两张盘的关系结构，给出可复核的相处观察。
              </div>
              <button
                onClick={() => runAnalysis()}
                style={{
                  minHeight: '48px', padding: '12px 32px', borderRadius: '8px', border: 'none',
                  background: 'linear-gradient(135deg, var(--ac), var(--ac-dim))',
                  color: 'var(--tx-inv)', fontSize: '14px', fontWeight: 600,
                  letterSpacing: '0.15em', cursor: 'pointer',
                  boxShadow: '0 18px 42px rgba(47,113,136,0.20)',
                  transition: 'transform 0.15s',
                }}
                onMouseEnter={e => { (e.currentTarget as HTMLElement).style.transform = 'translateY(-1px)'; }}
                onMouseLeave={e => { (e.currentTarget as HTMLElement).style.transform = 'translateY(0)'; }}
              >
                开始合盘分析
              </button>
              {formError && (
                <div style={{ marginTop: '20px', fontSize: '13px', color: '#dc2626' }}>
                  {formError}
                </div>
              )}
            </div>
          )}

          {analyzing && !analysis && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px', padding: '40px 0', color: 'var(--tx-3)', fontSize: '13px' }}>
              <div style={{
                width: '14px', height: '14px',
                border: '2px solid var(--bdr-med)', borderTopColor: 'var(--ac)',
                borderRadius: '50%', animation: 'spin 0.8s linear infinite',
              }} />
              正在对比双方命盘…
            </div>
          )}

          {analysis && <AiContent text={analysis} streaming={analyzing} />}

          {analysisError && (
            <div style={{ padding: '12px 16px', borderRadius: '10px', border: '1px solid var(--bdr)', background: 'var(--bg-card)', fontSize: '13px', color: 'var(--tx-2)', marginTop: '12px' }}>
              {analysisError}
            </div>
          )}
        </div>

        {/* ═══ 针对合盘的追问聊天框（仅分析完成后显示）═══════════ */}
        {analysis && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '16px' }}>
            <div style={{ fontSize: '11px', letterSpacing: '0.2em', color: 'var(--tx-3)', marginBottom: '4px' }}>
              针对此次合盘继续追问
            </div>

            {/* 快捷问题 */}
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              {[
                '双方关系结构有哪些互补？',
                '合作时要先约定哪些边界？',
                '关系长期相处要先看什么？',
                '哪方面最容易产生矛盾？',
                '资源与金钱观如何协调？',
              ].map(q => (
                <button
                  key={q}
                  onClick={() => { setQuestion(q); runAnalysis(q); }}
                  disabled={analyzing}
                  style={{
                    minHeight: '44px', fontSize: '12px', padding: '8px 14px',
                    borderRadius: '8px',
                    border: '1px solid var(--bdr-med)',
                    background: 'transparent', color: 'var(--tx-2)',
                    cursor: analyzing ? 'not-allowed' : 'pointer',
                    opacity: analyzing ? 0.5 : 1,
                    transition: 'border-color 0.15s',
                  }}
                  onMouseEnter={e => { if (!analyzing) (e.currentTarget as HTMLElement).style.borderColor = 'var(--ac-bdr)'; }}
                  onMouseLeave={e => { (e.currentTarget as HTMLElement).style.borderColor = 'var(--bdr-med)'; }}
                >
                  {q}
                </button>
              ))}
            </div>

            {/* 输入框 + 追问按钮 */}
            <div style={{ display: 'flex', gap: '8px' }}>
              <input
                type="text"
                aria-label="继续追问合盘分析"
                value={question}
                onChange={e => setQuestion(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter' && !analyzing) runAnalysis(question || undefined); }}
                placeholder="继续追问，如：发生分歧时，双方各自容易卡在哪里？"
                disabled={analyzing}
                className="input-base"
                style={{ fontSize: '13px', flex: 1 }}
              />
              <button
                onClick={() => runAnalysis(question || undefined)}
                disabled={analyzing}
                style={{
                  padding: '10px 20px', borderRadius: 'var(--r-sm)', border: 'none',
                  background: analyzing ? 'var(--bg-2)' : 'var(--tx-0)',
                  color: analyzing ? 'var(--tx-3)' : 'var(--tx-inv)',
                  fontSize: '13px', fontWeight: 500,
                  cursor: analyzing ? 'not-allowed' : 'pointer',
                  transition: 'all 0.15s', whiteSpace: 'nowrap',
                }}
              >
                {analyzing ? '分析中…' : '继续追问'}
              </button>
            </div>
          </div>
        )}
      </div>

      <style>{`
        @media (max-width: 680px) {
          .heming-grid { grid-template-columns: 1fr !important; }
        }
      `}</style>
    </main>
  );
}
