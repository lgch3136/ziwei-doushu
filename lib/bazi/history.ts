'use client';

import { useCallback, useEffect, useState } from 'react';
import type { BirthFormState } from '@/components/BirthForm';
import { formatBirthFormTime } from '@/lib/ziwei/share';

const STORAGE_KEY = 'bazi_history';
const MAX_ENTRIES = 10;

export interface BaziHistoryEntry {
  id: string;
  label: string;
  form: BirthFormState;
  targetYear: number;
  targetMonth?: number;
  savedAt: number;
}

export function buildBaziHistoryLabel(form: BirthFormState, targetYear: number, targetMonth?: number) {
  return [
    form.name,
    `${form.year}年${form.month}月${form.day}日`,
    formatBirthFormTime(form),
    form.city || form.province || '',
    form.gender === 'male' ? '男' : '女',
    `观${targetYear}${targetMonth ? `年${targetMonth}月` : ''}`,
  ].filter(Boolean).join(' · ');
}

function sameText(left?: string, right?: string) {
  return (left ?? '').trim() === (right ?? '').trim();
}

export function isSameBaziForm(left: BirthFormState, right: BirthFormState) {
  return sameText(left.name, right.name) &&
    left.year === right.year &&
    left.month === right.month &&
    left.day === right.day &&
    left.gender === right.gender &&
    left.unknownTime === right.unknownTime &&
    (left.timePrecision ?? 'clock') === (right.timePrecision ?? 'clock') &&
    left.clockHour === right.clockHour &&
    left.clockMinute === right.clockMinute &&
    sameText(left.province, right.province) &&
    sameText(left.city, right.city) &&
    left.longitude === right.longitude;
}

export function isSameBaziHistoryEntry(entry: BaziHistoryEntry, form: BirthFormState, targetYear: number, targetMonth?: number) {
  return entry.targetYear === targetYear &&
    (entry.targetMonth ?? 0) === (targetMonth ?? 0) &&
    isSameBaziForm(entry.form, form);
}

export function useBaziHistory() {
  const [history, setHistory] = useState<BaziHistoryEntry[]>([]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) setHistory(JSON.parse(raw));
    } catch {
      // localStorage unavailable; history is a convenience only.
    }
  }, []);

  const save = useCallback((form: BirthFormState, targetYear: number, targetMonth?: number) => {
    const entry: BaziHistoryEntry = {
      id: Date.now().toString(),
      label: buildBaziHistoryLabel(form, targetYear, targetMonth),
      form,
      targetYear,
      targetMonth,
      savedAt: Date.now(),
    };

    setHistory(prev => {
      const deduped = prev.filter(item => !isSameBaziHistoryEntry(item, form, targetYear, targetMonth));
      const updated = [entry, ...deduped].slice(0, MAX_ENTRIES);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
      } catch {}
      return updated;
    });
  }, []);

  const remove = useCallback((id: string) => {
    setHistory(prev => {
      const updated = prev.filter(item => item.id !== id);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
      } catch {}
      return updated;
    });
  }, []);

  return { history, save, remove };
}
