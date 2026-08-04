import { describe, expect, it } from 'vitest';
import {
  getDaXianYearRange,
  getZiweiTargetHourIndex,
  getNominalAge,
  normalizeLiunianYear,
  normalizeZiweiTargetMoment,
} from '@/lib/ziwei/time-navigation';

describe('流年输入', () => {
  it('保留有效年份', () => {
    expect(normalizeLiunianYear('2027')).toBe(2027);
  });

  it('限制超出支持范围的年份', () => {
    expect(normalizeLiunianYear('1899')).toBe(1900);
    expect(normalizeLiunianYear(2101)).toBe(2100);
  });

  it('空输入回到当前年份', () => {
    expect(normalizeLiunianYear('')).toBe(new Date().getFullYear());
  });

  it('按公历年计算虚岁', () => {
    expect(getNominalAge(1987, 2026)).toBe(40);
  });

  it('将大限虚岁换算为对应公历区间', () => {
    expect(getDaXianYearRange(1987, 34, 43)).toEqual([2020, 2029]);
  });

  it('规范化观察时刻并按月份限制日期', () => {
    expect(normalizeZiweiTargetMoment(
      { year: 2026, month: 2, day: 31, hour: 25, minute: -2 },
      { year: 2026, month: 8, day: 13, hour: 9, minute: 30 },
    )).toEqual({ year: 2026, month: 2, day: 28, hour: 23, minute: 0 });
  });

  it('把民用钟点换算为早晚子时兼容的时辰索引', () => {
    expect(getZiweiTargetHourIndex(0)).toBe(0);
    expect(getZiweiTargetHourIndex(9)).toBe(5);
    expect(getZiweiTargetHourIndex(23)).toBe(12);
  });
});
