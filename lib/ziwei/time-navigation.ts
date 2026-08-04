import { getShanghaiDateTimeParts } from '@/lib/shared/shanghai-date';

export const MIN_LIUNIAN_YEAR = 1900;
export const MAX_LIUNIAN_YEAR = 2100;

export interface ZiweiTargetMoment {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

export function getDefaultZiweiTargetMoment(): ZiweiTargetMoment {
  return getShanghaiDateTimeParts();
}

export function normalizeLiunianYear(value: string | number): number {
  const parsed = typeof value === 'number' ? value : parseInt(value, 10);
  if (!Number.isInteger(parsed)) return new Date().getFullYear();
  return Math.min(MAX_LIUNIAN_YEAR, Math.max(MIN_LIUNIAN_YEAR, parsed));
}

export function daysInGregorianMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function normalizeZiweiTargetMoment(
  value: Partial<Record<keyof ZiweiTargetMoment, string | number | null | undefined>>,
  fallback = getDefaultZiweiTargetMoment(),
): ZiweiTargetMoment {
  const parse = (input: string | number | null | undefined, defaultValue: number) => {
    const parsed = typeof input === 'number' ? input : parseInt(input ?? '', 10);
    return Number.isInteger(parsed) ? parsed : defaultValue;
  };
  const year = normalizeLiunianYear(parse(value.year, fallback.year));
  const month = Math.min(12, Math.max(1, parse(value.month, fallback.month)));
  const day = Math.min(
    daysInGregorianMonth(year, month),
    Math.max(1, parse(value.day, fallback.day)),
  );
  const hour = Math.min(23, Math.max(0, parse(value.hour, fallback.hour)));
  const minute = Math.min(59, Math.max(0, parse(value.minute, fallback.minute)));
  return { year, month, day, hour, minute };
}

export function isValidZiweiTargetMoment(value: ZiweiTargetMoment): boolean {
  if (!Number.isInteger(value.year) || value.year < MIN_LIUNIAN_YEAR || value.year > MAX_LIUNIAN_YEAR) return false;
  if (!Number.isInteger(value.month) || value.month < 1 || value.month > 12) return false;
  if (!Number.isInteger(value.day) || value.day < 1 || value.day > daysInGregorianMonth(value.year, value.month)) return false;
  return Number.isInteger(value.hour) && value.hour >= 0 && value.hour <= 23
    && Number.isInteger(value.minute) && value.minute >= 0 && value.minute <= 59;
}

export function getZiweiTargetHourIndex(hour: number): number {
  if (hour === 0) return 0;
  if (hour === 23) return 12;
  return Math.floor((hour + 1) / 2);
}

export function formatZiweiTargetDate(value: ZiweiTargetMoment): string {
  return `${value.year}-${String(value.month).padStart(2, '0')}-${String(value.day).padStart(2, '0')}`;
}

export function formatZiweiTargetTime(value: ZiweiTargetMoment): string {
  return `${String(value.hour).padStart(2, '0')}:${String(value.minute).padStart(2, '0')}`;
}

export function getNominalAge(birthYear: number, targetYear: number): number {
  return targetYear - birthYear + 1;
}

export function getDaXianYearRange(
  birthYear: number,
  startAge: number,
  endAge: number,
): [number, number] {
  return [birthYear + startAge - 1, birthYear + endAge - 1];
}
