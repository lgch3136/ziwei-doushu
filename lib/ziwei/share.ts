import type { BirthFormState } from '@/components/BirthForm';
import type { BirthInfo } from './types';
import { SHICHEN } from './constants';

/** 根据出生地民用时刻、经度和时区标准经线计算地方平太阳时时辰支。 */
export function calcTrueSolarBranch(clockHour: number, clockMinute: number, longitude: number, standardMeridian = 120): number {
  const { totalMinutes: solar } = calcLongitudeAdjustedClock(clockHour, clockMinute, longitude, standardMeridian);
  if (solar >= 1380 || solar < 60) return 0;
  return Math.floor((solar - 60) / 120) + 1;
}

export function calcLongitudeAdjustedClock(clockHour: number, clockMinute: number, longitude: number, standardMeridian = 120) {
  const adjusted = clockHour * 60 + clockMinute + Math.round((longitude - standardMeridian) * 4);
  const totalMinutes = ((adjusted % 1440) + 1440) % 1440;
  return {
    totalMinutes,
    dayOffset: (adjusted - totalMinutes) / 1440,
    clockHour: Math.floor(totalMinutes / 60),
    clockMinute: totalMinutes % 60,
  };
}

function toIztroTimeIndex(totalMinutes: number) {
  if (totalMinutes >= 1380) return 12;
  if (totalMinutes < 60) return 0;
  return Math.floor((totalMinutes - 60) / 120) + 1;
}

/** BirthFormState → BirthInfo
 *
 * 民用出生时刻始终保留在 year/month/day/clockHour/clockMinute；经度差校正结果
 * 另存为地方平太阳时字段，避免把校正钟点误用于北京时间的节气边界。
 */
export function formToBirthInfo(form: BirthFormState): BirthInfo {
  const y = parseInt(form.year) || 0;
  const m = parseInt(form.month) || 0;
  const d = parseInt(form.day) || 0;
  const civilClockHour = parseInt(form.clockHour) || 0;
  const civilClockMinute = parseInt(form.clockMinute) || 0;
  let adjustedClock: ReturnType<typeof calcLongitudeAdjustedClock> | undefined;
  let localMeanSolarYear = y;
  let localMeanSolarMonth = m;
  let localMeanSolarDay = d;

  if (!form.unknownTime) {
    adjustedClock = calcLongitudeAdjustedClock(
      civilClockHour,
      civilClockMinute,
      form.longitude,
    );
    if (y > 0 && m > 0 && d > 0) {
      const date = new Date(Date.UTC(y, m - 1, d + adjustedClock.dayOffset));
      localMeanSolarYear = date.getUTCFullYear();
      localMeanSolarMonth = date.getUTCMonth() + 1;
      localMeanSolarDay = date.getUTCDate();
    }
  }

  const hour = form.unknownTime
    ? 0
    : toIztroTimeIndex(adjustedClock?.totalMinutes ?? 0);
  return {
    year: y, month: m, day: d,
    hour,
    clockHour: form.unknownTime ? undefined : civilClockHour,
    clockMinute: form.unknownTime ? undefined : civilClockMinute,
    localMeanSolarYear: form.unknownTime ? undefined : localMeanSolarYear,
    localMeanSolarMonth: form.unknownTime ? undefined : localMeanSolarMonth,
    localMeanSolarDay: form.unknownTime ? undefined : localMeanSolarDay,
    localMeanSolarHour: form.unknownTime ? undefined : adjustedClock?.clockHour,
    localMeanSolarMinute: form.unknownTime ? undefined : adjustedClock?.clockMinute,
    unknownTime: form.unknownTime,
    sourceTimePrecision: form.unknownTime
      ? 'unknown'
      : form.timePrecision === 'shichen'
        ? 'shichen'
        : 'minute',
    gender: form.gender,
    name: form.name || undefined,
    province: form.province || undefined,
    city: form.city || undefined,
    longitude: form.province ? form.longitude : undefined,
  };
}

/** BirthFormState → URLSearchParams（用于分享链接） */
export function formToSearchParams(form: BirthFormState): URLSearchParams {
  const p = new URLSearchParams();
  if (form.name) p.set('n', form.name);
  p.set('y', form.year);
  p.set('m', form.month);
  p.set('d', form.day);
  if (form.unknownTime) {
    p.set('u', '1');
  } else {
    p.set('h', form.clockHour);
    p.set('mi', form.clockMinute);
    if (form.timePrecision === 'shichen') p.set('tp', 's');
  }
  if (form.province) p.set('p', form.province);
  if (form.city) p.set('c', form.city);
  if (form.longitude && form.longitude !== 120) p.set('lo', String(form.longitude));
  p.set('g', form.gender === 'male' ? 'm' : 'f');
  return p;
}

/** URLSearchParams → Partial<BirthFormState>，不完整时返回 null */
export function searchParamsToForm(params: URLSearchParams): Partial<BirthFormState> | null {
  const year = params.get('y');
  const month = params.get('m');
  const day = params.get('d');
  if (!year || !month || !day) return null;
  return {
    name: params.get('n') || '',
    year,
    month,
    day,
    unknownTime: params.get('u') === '1',
    clockHour: params.get('h') || '',
    clockMinute: params.get('mi') || '',
    timePrecision: params.get('tp') === 's' ? 'shichen' : 'clock',
    province: params.get('p') || '',
    city: params.get('c') || '',
    longitude: parseFloat(params.get('lo') || '120'),
    gender: params.get('g') === 'f' ? 'female' : 'male',
  };
}

export function formatBirthFormTime(form: Pick<BirthFormState, 'unknownTime' | 'clockHour' | 'clockMinute' | 'longitude' | 'timePrecision'>) {
  if (form.unknownTime) return '时辰不详';
  if (!form.clockHour || !form.clockMinute) return '未填时间';
  if (form.timePrecision === 'shichen') {
    const branch = calcTrueSolarBranch(
      parseInt(form.clockHour, 10),
      parseInt(form.clockMinute, 10),
      form.longitude,
    );
    return SHICHEN[branch]?.name ?? '时辰待确认';
  }
  return `${form.clockHour.padStart(2, '0')}:${form.clockMinute.padStart(2, '0')}`;
}
