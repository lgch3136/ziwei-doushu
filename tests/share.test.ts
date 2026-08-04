import { describe, expect, it } from 'vitest';

import type { BirthFormState } from '../components/BirthForm';
import {
  formatBirthFormTime,
  formToBirthInfo,
  formToSearchParams,
  searchParamsToForm,
} from '../lib/ziwei/share';
import { isSameHistoryForm } from '../lib/ziwei/history';

const BASE_FORM: BirthFormState = {
  name: '测试',
  year: '1990',
  month: '5',
  day: '12',
  clockHour: '9',
  clockMinute: '30',
  timePrecision: 'clock',
  unknownTime: false,
  province: '浙江',
  city: '杭州',
  longitude: 120.2,
  gender: 'male',
};

describe('birth time precision', () => {
  it('does not invent 08:00 when a shared link has no time', () => {
    const parsed = searchParamsToForm(new URLSearchParams('y=1990&m=5&d=12&g=m'));

    expect(parsed?.clockHour).toBe('');
    expect(parsed?.clockMinute).toBe('');
  });

  it('round-trips a shichen-only selection without presenting synthetic clock precision', () => {
    const form: BirthFormState = {
      ...BASE_FORM,
      clockHour: '2',
      clockMinute: '0',
      timePrecision: 'shichen',
      province: '',
      city: '',
      longitude: 120,
    };
    const params = formToSearchParams(form);
    const parsed = searchParamsToForm(params);

    expect(params.get('tp')).toBe('s');
    expect(parsed?.timePrecision).toBe('shichen');
    expect(formatBirthFormTime(form)).toBe('丑时');
  });

  it('keeps exact and unknown time labels distinct', () => {
    expect(formatBirthFormTime(BASE_FORM)).toBe('09:30');
    expect(formatBirthFormTime({ ...BASE_FORM, unknownTime: true })).toBe('时辰不详');
  });

  it('preserves civil time and stores longitude correction separately', () => {
    const lateRat = formToBirthInfo({
      ...BASE_FORM,
      year: '1988', month: '2', day: '15',
      clockHour: '23', clockMinute: '30',
      province: '北京', city: '北京', longitude: 116.4,
    });

    expect(lateRat).toMatchObject({
      year: 1988,
      month: 2,
      day: 15,
      clockHour: 23,
      clockMinute: 30,
      hour: 12,
      localMeanSolarYear: 1988,
      localMeanSolarMonth: 2,
      localMeanSolarDay: 15,
      localMeanSolarHour: 23,
      localMeanSolarMinute: 16,
    });
  });

  it('keeps different people, locations and unknown-time charts as separate history entries', () => {
    expect(isSameHistoryForm(BASE_FORM, { ...BASE_FORM })).toBe(true);
    expect(isSameHistoryForm(BASE_FORM, { ...BASE_FORM, name: '另一位' })).toBe(false);
    expect(isSameHistoryForm(BASE_FORM, { ...BASE_FORM, city: '宁波', longitude: 121.55 })).toBe(false);
    expect(isSameHistoryForm(BASE_FORM, { ...BASE_FORM, unknownTime: true })).toBe(false);
  });
});
