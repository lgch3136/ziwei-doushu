import { afterEach, describe, expect, it, vi } from 'vitest';

import { ALL_BOOKS, searchClassics } from '../lib/classics';
import { generateChart, mapStarType } from '../lib/ziwei/algorithm';
import { STAR_DESCRIPTIONS } from '../lib/ziwei/constants';
import { detectPatterns } from '../lib/ziwei/patterns';
import { generateLiunianTransitLayer } from '../lib/ziwei/transit';
import { getShanghaiDateParts } from '../lib/shared/shanghai-date';

afterEach(() => {
  vi.useRealTimers();
});

describe('professional methodology boundaries', () => {
  it('keeps every Ziwei library item tied to a text identity and source', () => {
    for (const book of ALL_BOOKS) {
      expect(book.sourceUrl).toMatch(/^https:\/\//);
      expect(book.edition).toBeTruthy();
      expect(book.reliability).toBeTruthy();
      for (const chapter of book.chapters) {
        for (const paragraph of chapter.paragraphs) {
          expect(paragraph.textType ?? book.contentStatus).toMatch(/原文短摘|编校摘要/);
          expect(paragraph.sourceUrl ?? book.sourceUrl).toMatch(/^https:\/\//);
        }
      }
    }

    const summaryBook = ALL_BOOKS.find(book => book.slug === 'quanshu');
    const excerptBook = ALL_BOOKS.find(book => book.slug === 'gusuifu');
    expect(summaryBook?.contentStatus).toBe('编校摘要');
    expect(excerptBook?.contentStatus).toBe('原文短摘');
    expect(searchClassics('紫微', 20).every(hit => Boolean(hit.textType && hit.sourceUrl))).toBe(true);
  });

  it('returns only bounded combination indexes, not personalized disaster claims', () => {
    const chart = generateChart({
      year: 1987, month: 7, day: 18, hour: 8, gender: 'male',
    });
    const patterns = detectPatterns(chart);
    const visibleText = patterns.map(pattern => [
      pattern.description,
      pattern.boundary,
      pattern.source,
    ].join(' ')).join(' ');

    expect(patterns.every(pattern => pattern.level === 'neutral')).toBe(true);
    expect(patterns.every(pattern => Boolean(pattern.kind && pattern.sourceStatus && pattern.sourceUrl && pattern.boundary))).toBe(true);
    expect(visibleText).not.toMatch(/血光|手术|死亡|夭折|牢狱|必离|大富大贵|生离死别/);
    expect(detectPatterns(generateChart({
      year: 1987, month: 7, day: 18, hour: 0, gender: 'male', unknownTime: true,
    }))).toEqual([]);
  });

  it('does not classify solitary or romance markers as lucky stars', () => {
    expect(mapStarType('孤辰', 'flower')).toBe('minor');
    expect(mapStarType('寡宿', 'flower')).toBe('minor');
    expect(mapStarType('红鸾', 'flower')).toBe('minor');
    expect(mapStarType('天喜', 'flower')).toBe('minor');
    expect(Object.values(STAR_DESCRIPTIONS).map(item => `${item.keywords}${item.nature}`).join('')).not.toMatch(/孤克|凶星|大富|贵|漂亮/);
  });

  it('switches Ziwei nominal age at Lunar New Year and rejects pre-birth flow years', () => {
    const birthInfo = { year: 1987, month: 7, day: 18, hour: 8, gender: 'male' as const };
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2020-01-24T12:00:00+08:00'));
    expect(generateChart(birthInfo).currentAge).toBe(33);
    vi.setSystemTime(new Date('2020-01-25T12:00:00+08:00'));
    expect(generateChart(birthInfo).currentAge).toBe(34);
    expect(() => generateLiunianTransitLayer(birthInfo, 1986)).toThrow('流年超出支持范围');
  });

  it('uses Asia Shanghai for default observation dates', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-07-12T16:30:00Z'));
    expect(getShanghaiDateParts()).toEqual({ year: 2026, month: 7, day: 13 });
  });
});
