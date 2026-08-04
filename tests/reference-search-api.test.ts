import { describe, expect, it } from 'vitest';
import { POST as searchBaziReferences } from '@/app/api/references/bazi-search/route';

function request(body: Record<string, unknown>) {
  return new Request('http://localhost/api/references/bazi-search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('bazi reference search api', () => {
  it('returns a compact comparison report for an entered birth time', async () => {
    const response = await searchBaziReferences(request({
      year: 1987,
      month: 7,
      day: 18,
      hour: 8,
      clockHour: 16,
      clockMinute: 5,
      longitude: 118.8,
      gender: 'male',
      mode: 'overall',
    }));
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data).toMatchObject({
      mode: 'overall',
      target: { unknownTime: false },
      coverage: { total: 22 },
    });
    expect(data.target.pillars).toHaveLength(4);
    expect(data.matches.length).toBeGreaterThan(0);
    expect(data.matches[0]).toHaveProperty('differences');
  });

  it('validates the birth date before running the comparison', async () => {
    const response = await searchBaziReferences(request({
      year: 1987,
      month: 2,
      day: 31,
      hour: 0,
      unknownTime: true,
      gender: 'male',
      mode: 'day-pillar',
    }));

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ error: '出生信息超出支持范围' });
  });
});
