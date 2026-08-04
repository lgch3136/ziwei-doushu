'use client';
import { useState, useMemo, useEffect, useId } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type { BirthInfo } from '@/lib/ziwei/types';
import { SHICHEN } from '@/lib/ziwei/constants';
import { PROVINCES } from '@/lib/ziwei/cities';
import { calcLongitudeAdjustedClock, calcTrueSolarBranch, formToBirthInfo } from '@/lib/ziwei/share';
import { MAX_BIRTH_YEAR, MIN_BIRTH_YEAR } from '@/lib/shared/date-limits';

export interface BirthFormState {
  name: string;
  year: string;
  month: string;
  day: string;
  clockHour: string;
  clockMinute: string;
  timePrecision?: 'clock' | 'shichen';
  unknownTime: boolean;
  province: string;
  city: string;
  longitude: number;
  gender: 'male' | 'female';
}

interface BirthFormProps {
  onSubmit: (info: BirthInfo, form: BirthFormState) => void;
  loading?: boolean;
  initialData?: Partial<BirthFormState>;
  onFormSave?: (data: BirthFormState) => void;
  /** 隐藏内部「立即起盘」按钮（合盘等场景由父级统一触发） */
  hideSubmit?: boolean;
  submitLabel?: string;
  loadingLabel?: string;
  /** 父级统一提交时递增，触发行内校验并聚焦首个缺失字段。 */
  validationSignal?: number;
  /** 表单中展示的民用时间口径。普通起盘为北京时间，国外参考命例为出生地时间。 */
  timeBasisLabel?: string;
  /** 民用时区对应的标准经线，用于地方平太阳时校正。 */
  standardMeridian?: number;
}

const SHICHEN_NAMES = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];

/** 检查日期是否合法 */
function isValidDate(y: number, m: number, d: number): boolean {
  if (!y || !m || !d) return false;
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
}

function formatLongitude(longitude: number) {
  return `${Math.abs(longitude).toFixed(1)}°${longitude >= 0 ? 'E' : 'W'}`;
}

export default function BirthForm({
  onSubmit,
  loading,
  initialData,
  onFormSave,
  hideSubmit,
  submitLabel = '生成命盘',
  loadingLabel = '紫微起盘中…',
  validationSignal = 0,
  timeBasisLabel = '北京时间',
  standardMeridian = 120,
}: BirthFormProps) {
  const formId = useId();

  const [form, setForm] = useState<BirthFormState>({
    name: initialData?.name ?? '',
    year: initialData?.year ?? '',
    month: initialData?.month ?? '',
    day: initialData?.day ?? '',
    clockHour: initialData?.clockHour ?? '',
    clockMinute: initialData?.clockMinute ?? '',
    timePrecision: initialData?.timePrecision ?? 'clock',
    unknownTime: initialData?.unknownTime ?? false,
    province: initialData?.province ?? '',
    city: initialData?.city ?? '',
    longitude: initialData?.longitude ?? 120,
    gender: initialData?.gender ?? 'male',
  });

  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [timeInputMode, setTimeInputMode] = useState<'clock' | 'shichen'>(initialData?.timePrecision ?? 'clock');

  // 表单状态变化时实时同步给父级（合盘等场景下父级靠这个收集双方数据）
  useEffect(() => {
    onFormSave?.({ ...form });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form]);

  const cityList = useMemo(() => {
    const prov = PROVINCES.find(p => p.name === form.province);
    return prov ? prov.cities : [];
  }, [form.province]);

  const hasClockTime = form.clockHour !== '' && form.clockMinute !== '';

  const branch = useMemo(() => {
    if (form.unknownTime || !hasClockTime) return null;
    return calcTrueSolarBranch(
      parseInt(form.clockHour, 10),
      parseInt(form.clockMinute, 10),
      form.longitude,
      standardMeridian,
    );
  }, [form.clockHour, form.clockMinute, form.longitude, form.unknownTime, hasClockTime, standardMeridian]);

  const offsetMin = Math.round((form.longitude - standardMeridian) * 4);
  const shichenInfo = branch == null ? null : SHICHEN[branch];
  const adjustedClock = useMemo(() => {
    if (!hasClockTime || form.unknownTime) return null;
    return calcLongitudeAdjustedClock(
      parseInt(form.clockHour, 10),
      parseInt(form.clockMinute, 10),
      form.longitude,
      standardMeridian,
    );
  }, [form.clockHour, form.clockMinute, form.longitude, form.unknownTime, hasClockTime, standardMeridian]);

  // ─── 校验逻辑 ───────────────────────────────────────────
  const y = parseInt(form.year) || 0;
  const m = parseInt(form.month) || 0;
  const d = parseInt(form.day) || 0;
  const dayCount = y && m ? new Date(y, m, 0).getDate() : 31;

  const errors = {
    year: !form.year ? '请选择出生年份'
      : y < MIN_BIRTH_YEAR || y > MAX_BIRTH_YEAR ? `年份范围：${MIN_BIRTH_YEAR}–${MAX_BIRTH_YEAR}`
      : '',
    month: !form.month ? '请选择月份' : '',
    day: !form.day ? '请选择日期'
      : form.year && form.month && !isValidDate(y, m, d) ? `${m}月没有${d}日`
      : '',
    time: !form.unknownTime && !hasClockTime ? '请选择精确时间、时辰，或标记时辰不详' : '',
  };
  const hasError = Object.values(errors).some(Boolean);

  useEffect(() => {
    if (validationSignal <= 0) return;
    setSubmitAttempted(true);
    setTouched({ year: true, month: true, day: true, time: true });
    const field = errors.year ? 'year' : errors.month ? 'month' : errors.day ? 'day' : errors.time ? 'time-panel' : null;
    if (!field) return;
    requestAnimationFrame(() => {
      const target = document.getElementById(`${formId}-${field}`);
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  // validationSignal is an explicit parent command; current form values are read on that render.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [validationSignal]);

  // ─── Summary chip：全部必填完成后显示 ───────────────────
  const dateComplete = !!form.year && !!form.month && !!form.day && !hasError;
  const timeComplete = form.unknownTime || (!!form.clockHour && !!form.clockMinute);
  const showSummary = dateComplete && timeComplete;
  const summaryText = showSummary
    ? [
        `${y}年${m}月${d}日`,
        form.city || (form.province ? form.province : ''),
        form.unknownTime ? '时辰不详' : branch == null ? '' : `${SHICHEN_NAMES[branch]}时`,
        form.gender === 'male' ? '男' : '女',
      ].filter(Boolean).join(' · ')
    : '';

  const handleProvince = (prov: string) => {
    setForm({ ...form, province: prov, city: '', longitude: 120 });
  };

  const handleClockChange = (value: string) => {
    const [hour = '', minute = ''] = value.split(':');
    setForm({
      ...form,
      clockHour: hour ? String(parseInt(hour, 10)) : '',
      clockMinute: minute ? String(parseInt(minute, 10)) : '',
      timePrecision: 'clock',
    });
    setTouched(current => ({ ...current, time: true }));
  };

  const selectShichen = (branchIndex: number) => {
    const solarMidpoint = branchIndex === 0 ? 0 : branchIndex * 120;
    const beijingMinutes = ((solarMidpoint - offsetMin) % 1440 + 1440) % 1440;
    setForm({
      ...form,
      clockHour: String(Math.floor(beijingMinutes / 60)),
      clockMinute: String(beijingMinutes % 60),
      timePrecision: 'shichen',
      unknownTime: false,
    });
    setTouched(current => ({ ...current, time: true }));
  };

  const handleCity = (cityName: string) => {
    const prov = PROVINCES.find(p => p.name === form.province);
    const cityData = prov?.cities.find(c => c.name === cityName);
    setForm({ ...form, city: cityName, longitude: cityData?.longitude ?? 120 });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitAttempted(true);
    setTouched({ year: true, month: true, day: true, time: true });
    if (hasError) {
      const field = errors.year ? 'year' : errors.month ? 'month' : errors.day ? 'day' : 'time-panel';
      requestAnimationFrame(() => {
        const target = document.getElementById(`${formId}-${field}`);
        target?.focus({ preventScroll: true });
        target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
      return;
    }
    onFormSave?.({ ...form });
    onSubmit(formToBirthInfo(form), { ...form });
  };

  // ─── 样式变量 ────────────────────────────────────────────
  const bg = 'var(--bg-card)';
  const border = 'var(--bdr-med)';
  const labelClr = 'var(--tx-2)';
  const inputBg = 'color-mix(in srgb, var(--bg-card) 74%, transparent)';
  const inputBorder = 'var(--bdr-med)';
  const inputClr = 'var(--tx-0)';
  const focusBorder = 'var(--focus-ring)';
  const errorClr = 'var(--seal)';
  const panelBg = 'var(--ac-bg)';
  const panelBorder = 'var(--bdr)';
  const accentText = 'var(--ac)';
  const summaryBg = 'var(--ac-bg)';
  const summaryBorder = 'var(--ac-bdr)';
  const summaryClr = 'var(--ac-dim)';

  const inputStyle = {
    background: inputBg,
    border: `1px solid ${inputBorder}`,
    color: inputClr,
    borderRadius: '8px',
    padding: '10px 14px',
    minHeight: '44px',
    fontSize: '16px',
    width: '100%',
    outline: 'none',
    transition: 'border-color 0.2s',
  } as React.CSSProperties;

  const errorInputStyle = { ...inputStyle, borderColor: errorClr };

  function FieldError({ msg, id }: { msg: string; id: string }) {
    return (
      <AnimatePresence>
        {msg && (
          <motion.p
            id={id}
            role="alert"
            initial={{ opacity: 0, y: -4, height: 0 }}
            animate={{ opacity: 1, y: 0, height: 'auto' }}
            exit={{ opacity: 0, y: -4, height: 0 }}
            transition={{ duration: 0.18 }}
            style={{ color: errorClr, fontSize: '11px', marginTop: '4px' }}
          >
            ✕ {msg}
          </motion.p>
        )}
      </AnimatePresence>
    );
  }

  const showErr = (field: string) => touched[field] || submitAttempted;

  return (
    <motion.form
      onSubmit={handleSubmit}
      noValidate
      className="birth-form"
      aria-label="生辰资料"
      style={{ background: bg, border: `1px solid ${border}`, borderRadius: '8px', padding: '28px', backdropFilter: 'blur(20px)', boxShadow: 'var(--sh-md)' }}
    >
      {/* 标题 */}
      <h3 style={{ color: accentText, fontSize: '12px', letterSpacing: 0, textAlign: 'center', marginBottom: '20px', fontWeight: 500 }}>
        输入生辰资料
      </h3>

      {/* ── 姓名 ── */}
      <div style={{ marginBottom: '16px' }}>
        <label htmlFor={`${formId}-name`} style={{ display: 'block', fontSize: '11px', color: labelClr, marginBottom: '6px', letterSpacing: 0 }}>姓名（可选）</label>
        <input
          id={`${formId}-name`}
          type="text"
          placeholder="请输入姓名"
          value={form.name}
          onChange={e => setForm({ ...form, name: e.target.value })}
          style={inputStyle}
          onFocus={e => { e.target.style.borderColor = focusBorder; }}
          onBlur={e => { e.target.style.borderColor = inputBorder; }}
        />
      </div>

      {/* ── 出生日期 ── */}
      <div style={{ marginBottom: '16px' }}>
        <span id={`${formId}-date-label`} style={{ display: 'block', fontSize: '11px', color: labelClr, marginBottom: '6px', letterSpacing: 0 }}>出生日期（公历）</span>
        <div role="group" aria-labelledby={`${formId}-date-label`} className="birth-date-grid">
          <div className="birth-date-field birth-date-year">
            <input
              id={`${formId}-year`}
              type="number"
              inputMode="numeric"
              min={MIN_BIRTH_YEAR}
              max={MAX_BIRTH_YEAR}
              placeholder="年份"
              value={form.year}
              aria-label="出生年份"
              aria-invalid={Boolean(showErr('year') && errors.year)}
              aria-describedby={showErr('year') && errors.year ? `${formId}-year-error` : undefined}
              onChange={e => { setForm({ ...form, year: e.target.value }); setTouched(t => ({ ...t, year: true })); }}
              style={showErr('year') && errors.year ? errorInputStyle : inputStyle}
            />
            <FieldError id={`${formId}-year-error`} msg={showErr('year') ? errors.year : ''} />
          </div>
          <div className="birth-date-field">
            <select
              id={`${formId}-month`}
              value={form.month}
              aria-label="出生月份"
              aria-invalid={Boolean(showErr('month') && errors.month)}
              aria-describedby={showErr('month') && errors.month ? `${formId}-month-error` : undefined}
              onChange={e => { setForm({ ...form, month: e.target.value }); setTouched(t => ({ ...t, month: true })); }}
              style={showErr('month') && errors.month ? errorInputStyle : inputStyle}
            >
              <option value="">月份</option>
              {Array.from({ length: 12 }, (_, i) => i + 1).map(mo => (
                <option key={mo} value={String(mo)}>{mo} 月</option>
              ))}
            </select>
            <FieldError id={`${formId}-month-error`} msg={showErr('month') ? errors.month : ''} />
          </div>
          <div className="birth-date-field">
            <select
              id={`${formId}-day`}
              value={form.day}
              aria-label="出生日期"
              aria-invalid={Boolean(showErr('day') && errors.day)}
              aria-describedby={showErr('day') && errors.day ? `${formId}-day-error` : undefined}
              onChange={e => { setForm({ ...form, day: e.target.value }); setTouched(t => ({ ...t, day: true })); }}
              style={showErr('day') && errors.day ? errorInputStyle : inputStyle}
            >
              <option value="">日期</option>
              {Array.from({ length: dayCount }, (_, i) => i + 1).map(dy => (
                <option key={dy} value={String(dy)}>{dy} 日</option>
              ))}
            </select>
            <FieldError id={`${formId}-day-error`} msg={showErr('day') ? errors.day : ''} />
          </div>
        </div>
      </div>

      {/* ── 出生地点 ── */}
      <div style={{ marginBottom: '16px' }}>
        <span id={`${formId}-place-label`} style={{ display: 'block', fontSize: '11px', color: labelClr, marginBottom: '6px', letterSpacing: 0 }}>出生地点（建议填写）</span>
        <div role="group" aria-labelledby={`${formId}-place-label`} className="birth-place-grid">
          <select
            value={form.province}
            aria-label="出生省份或直辖市"
            onChange={e => handleProvince(e.target.value)}
            style={inputStyle}
            onFocus={e => { e.target.style.borderColor = focusBorder; }}
            onBlur={e => { e.target.style.borderColor = inputBorder; }}
          >
            <option value="">省份 / 直辖市</option>
            {PROVINCES.map(p => (
              <option key={p.name} value={p.name}>{p.name}</option>
            ))}
          </select>
          <select
            value={form.city}
            aria-label="出生城市"
            onChange={e => handleCity(e.target.value)}
            disabled={!form.province}
            style={{ ...inputStyle, opacity: form.province ? 1 : 0.45 }}
            onFocus={e => { e.target.style.borderColor = focusBorder; }}
            onBlur={e => { e.target.style.borderColor = inputBorder; }}
          >
            <option value="">{form.province ? '城市' : '先选省份'}</option>
            {cityList.map(c => (
              <option key={c.name} value={c.name}>{c.name}</option>
            ))}
          </select>
        </div>
        <AnimatePresence mode="wait">
          {form.city ? (
            <motion.p
              key="location-info"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              style={{ fontSize: '10px', color: 'var(--tx-2)', marginTop: '5px' }}
            >
              {form.city} · 经度 {formatLongitude(form.longitude)} · 地方平太阳时校正 {offsetMin > 0 ? '+' : ''}{offsetMin} 分钟
            </motion.p>
          ) : (
            <motion.p
              key="location-hint"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              style={{ fontSize: '10px', color: 'var(--tx-3)', marginTop: '5px' }}
            >
              {form.province ? '请继续选择城市，再进行出生时间的经度校正' : '未填地点时按北京时间起盘；临界时辰建议补充出生地'}
            </motion.p>
          )}
        </AnimatePresence>
      </div>

      {/* ── 出生时间 ── */}
      <div style={{ marginBottom: '16px' }}>
        <span id={`${formId}-time-label`} style={{ display: 'block', fontSize: '11px', color: labelClr, marginBottom: '6px', letterSpacing: 0 }}>出生时间（{timeBasisLabel}）</span>
        <div
          id={`${formId}-time-panel`}
          className="birth-time-panel"
          tabIndex={-1}
          aria-invalid={Boolean(showErr('time') && errors.time)}
          style={{ borderRadius: '8px', padding: '12px', background: panelBg, border: `1px solid ${showErr('time') && errors.time ? errorClr : panelBorder}`, opacity: form.unknownTime ? 0.52 : 1, transition: 'opacity 0.2s, border-color 0.2s' }}
        >
          <div className="birth-time-modes" role="group" aria-label="出生时间输入方式">
            <button
              type="button"
              aria-pressed={timeInputMode === 'clock'}
              data-active={timeInputMode === 'clock'}
              disabled={form.unknownTime}
              onClick={() => {
                setTimeInputMode('clock');
                setForm({ ...form, timePrecision: 'clock' });
              }}
            >精确时间</button>
            <button
              type="button"
              aria-pressed={timeInputMode === 'shichen'}
              data-active={timeInputMode === 'shichen'}
              disabled={form.unknownTime}
              onClick={() => {
                setTimeInputMode('shichen');
                setForm({ ...form, timePrecision: 'shichen' });
              }}
            >只知时辰</button>
          </div>

          {timeInputMode === 'clock' ? (
            <div role="group" aria-labelledby={`${formId}-time-label`} className="birth-clock-row">
              <input
                id={`${formId}-clock`}
                type="time"
                step="60"
                aria-label="出生时间"
                aria-invalid={Boolean(showErr('time') && errors.time)}
                disabled={form.unknownTime}
                value={hasClockTime ? `${form.clockHour.padStart(2, '0')}:${form.clockMinute.padStart(2, '0')}` : ''}
                onChange={event => handleClockChange(event.target.value)}
                style={inputStyle}
              />
              <small>请按出生证明或家人记录填写</small>
            </div>
          ) : (
            <div className="birth-shichen-grid" role="group" aria-label="选择出生时辰">
              {SHICHEN_NAMES.map((name, index) => (
                <button
                  key={name}
                  type="button"
                  disabled={form.unknownTime}
                  data-active={branch === index}
                  aria-pressed={branch === index}
                  onClick={() => selectShichen(index)}
                >
                  <strong>{name}时</strong>
                  <small>{SHICHEN[index]?.range}</small>
                </button>
              ))}
            </div>
          )}

          <div className="birth-time-result" aria-live="polite">
            {branch == null || !adjustedClock ? (
              <span>选择时间后，这里会显示校正时刻与对应时辰</span>
            ) : (
              <>
                <span>{form.city ? '地方平太阳时' : `按${timeBasisLabel}`} {String(adjustedClock.clockHour).padStart(2, '0')}:{String(adjustedClock.clockMinute).padStart(2, '0')}</span>
                <strong>{SHICHEN_NAMES[branch]}时</strong>
                {shichenInfo && <small>{shichenInfo.range}</small>}
              </>
            )}
          </div>
        </div>
        <FieldError id={`${formId}-time-error`} msg={showErr('time') ? errors.time : ''} />
        <label style={{ display: 'flex', alignItems: 'center', gap: '7px', marginTop: '8px', cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={form.unknownTime}
            onChange={e => {
              setForm({ ...form, unknownTime: e.target.checked });
              setTouched(current => ({ ...current, time: true }));
            }}
            style={{ width: '14px', height: '14px', borderRadius: '4px', cursor: 'pointer' }}
          />
          <span style={{ fontSize: '10px', color: 'var(--tx-3)' }}>
            时辰不详；系统会标记暂排，时柱相关内容不作确定判断
          </span>
        </label>
      </div>

      {/* ── 性别 ── */}
      <div style={{ marginBottom: '20px' }}>
        <span id={`${formId}-gender-label`} style={{ display: 'block', fontSize: '11px', color: labelClr, marginBottom: '6px', letterSpacing: 0 }}>性别</span>
        <div role="radiogroup" aria-labelledby={`${formId}-gender-label`} style={{ display: 'flex', gap: '10px' }}>
          {(['male', 'female'] as const).map(g => {
            const active = form.gender === g;
            const isMale = g === 'male';
            const accent = isMale ? '47,113,136' : '143,63,80';
            return (
              <motion.button
                key={g}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setForm({ ...form, gender: g })}
                whileTap={{ scale: 0.97 }}
                style={{
                  flex: 1,
                  padding: '11px',
                  borderRadius: '8px',
                  minHeight: '44px',
                  fontSize: '13px',
                  fontWeight: 500,
                  border: `1px solid ${active ? `rgba(${accent},0.6)` : inputBorder}`,
                  background: active ? `rgba(${accent},0.08)` : inputBg,
                  color: active ? `rgba(${accent},0.92)` : 'var(--tx-2)',
                  transition: 'all 0.2s',
                  cursor: 'pointer',
                }}
              >
                {isMale ? '男' : '女'}
              </motion.button>
            );
          })}
        </div>
      </div>

      {/* ── 确认信息 Summary Chip ── */}
      <AnimatePresence>
        {showSummary && (
          <motion.div
            initial={{ opacity: 0, y: -8, height: 0, marginBottom: 0 }}
            animate={{ opacity: 1, y: 0, height: 'auto', marginBottom: 12 }}
            exit={{ opacity: 0, y: -8, height: 0, marginBottom: 0 }}
            transition={{ duration: 0.25, ease: 'easeOut' }}
          >
            <div style={{
              background: summaryBg,
              border: `1px solid ${summaryBorder}`,
              borderRadius: '8px',
              padding: '9px 14px',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
            }}>
              <span style={{ fontSize: '12px', color: summaryClr }}>✓</span>
              <span style={{ fontSize: '11px', color: summaryClr, letterSpacing: 0, flex: 1 }}>
                {summaryText}
              </span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── 提交按钮 ── */}
      {!hideSubmit && <motion.button
        type="submit"
        disabled={loading}
        whileHover={loading ? {} : { scale: 1.01 }}
        whileTap={loading ? {} : { scale: 0.98 }}
        style={{
          width: '100%',
          padding: '14px',
          borderRadius: '8px',
          minHeight: '48px',
          fontSize: '13px',
          fontWeight: 600,
          letterSpacing: 0,
          border: 'none',
          cursor: loading ? 'not-allowed' : 'pointer',
          background: loading
            ? 'var(--ac-bg)'
            : 'var(--ac)',
          color: loading ? 'var(--tx-3)' : 'var(--tx-inv)',
          boxShadow: loading ? 'none' : '0 18px 42px rgba(47,113,136,0.22)',
          transition: 'all 0.2s',
        }}
      >
        {loading ? (
          <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
            <motion.span
              animate={{ rotate: 360 }}
              transition={{ repeat: Infinity, duration: 1, ease: 'linear' }}
              style={{ display: 'inline-block', width: '12px', height: '12px', border: '2px solid currentColor', borderTopColor: 'transparent', borderRadius: '50%' }}
            />
            {loadingLabel}
          </span>
        ) : submitLabel}
      </motion.button>}
    </motion.form>
  );
}
