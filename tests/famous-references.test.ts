import { describe, expect, it } from 'vitest';
import {
  FAMOUS_REFERENCES,
  canonicalizeFamousReference,
  famousReferenceToBirthInfo,
  getFamousReference,
  validateFamousReferences,
} from '@/lib/references';

describe('famous reference provenance', () => {
  it('keeps the published dataset internally valid and uniquely versioned', () => {
    expect(validateFamousReferences()).toEqual([]);
    expect(new Set(FAMOUS_REFERENCES.map(item => `${item.id}@${item.revision}`)).size).toBe(FAMOUS_REFERENCES.length);
  });

  it('normalizes Steve Jobs without treating San Francisco clock time as Beijing time', () => {
    const reference = getFamousReference('steve-jobs')!;
    const canonical = canonicalizeFamousReference(reference);
    expect(canonical.utcInstant).toBe('1955-02-25T03:15:00.000Z');
    expect(canonical.localMeanSolar).toMatchObject({ year: 1955, month: 2, day: 24, hour: 19, minute: 5 });
    expect(canonical.ziweiHourIndex).toBe(10);
    expect(canonical.beijingCivil).toMatchObject({ year: 1955, month: 2, day: 25, hour: 11, minute: 15 });
  });

  it('keeps rounded biography time visibly uncertain', () => {
    const yao = getFamousReference('yao-ming')!;
    expect(yao.birth.precision).toBe('rounded');
    expect(yao.evidence[0].citationNote).toContain('约时');
    expect(famousReferenceToBirthInfo(yao).sourceTimePrecision).toBe('rounded');
  });

  it('does not leak a placeholder clock into date-only cases', () => {
    const info = famousReferenceToBirthInfo(getFamousReference('faye-wong')!);
    expect(info.unknownTime).toBe(true);
    expect(info.clockHour).toBeUndefined();
    expect(info.clockMinute).toBeUndefined();
    expect(info.localMeanSolarHour).toBeUndefined();
    expect(info.solarTermHour).toBeUndefined();
  });

  it('derives the late-rat index instead of accepting a handwritten branch index', () => {
    const jobs = getFamousReference('steve-jobs')!;
    const late = {
      ...jobs,
      id: 'late-rat-test',
      birth: { ...jobs.birth, localTime: '23:40', place: { ...jobs.birth.place, longitude: -120 } },
    };
    expect(canonicalizeFamousReference(late).ziweiHourIndex).toBe(12);
  });
});
