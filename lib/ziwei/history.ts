import { useEffect, useState, useCallback } from 'react';
import type { BirthFormState } from '@/components/BirthForm';
import { formatBirthFormTime } from './share';

const STORAGE_KEY = 'ziwei_history';
const MAX_ENTRIES = 10;

export interface HistoryEntry {
  id: string;
  label: string;
  form: BirthFormState;
  savedAt: number;
}

export function isSameHistoryForm(left: BirthFormState, right: BirthFormState) {
  return left.name.trim() === right.name.trim()
    && left.year === right.year
    && left.month === right.month
    && left.day === right.day
    && left.gender === right.gender
    && left.unknownTime === right.unknownTime
    && (left.timePrecision ?? 'clock') === (right.timePrecision ?? 'clock')
    && left.clockHour === right.clockHour
    && left.clockMinute === right.clockMinute
    && left.province === right.province
    && left.city === right.city
    && left.longitude === right.longitude;
}

export function useHistory() {
  const [history, setHistory] = useState<HistoryEntry[]>([]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) setHistory(JSON.parse(raw));
    } catch { /* localStorage 不可用时静默失败 */ }
  }, []);

  const save = useCallback((form: BirthFormState) => {
    const label = [
      form.name,
      `${form.year}年${form.month}月${form.day}日`,
      formatBirthFormTime(form),
      form.city || form.province || '',
      form.gender === 'male' ? '男' : '女',
    ].filter(Boolean).join(' · ');

    const entry: HistoryEntry = {
      id: Date.now().toString(),
      label,
      form,
      savedAt: Date.now(),
    };

    setHistory(prev => {
      // 只有完整身份与校时信息相同才合并，避免不同地点或未知时辰命盘互相覆盖。
      const deduped = prev.filter(entry => !isSameHistoryForm(entry.form, form));
      const updated = [entry, ...deduped].slice(0, MAX_ENTRIES);
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(updated)); } catch {}
      return updated;
    });
  }, []);

  const remove = useCallback((id: string) => {
    setHistory(prev => {
      const updated = prev.filter(e => e.id !== id);
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(updated)); } catch {}
      return updated;
    });
  }, []);

  return { history, save, remove };
}
