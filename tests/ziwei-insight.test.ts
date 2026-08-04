import { describe, expect, it } from 'vitest';

import { generateChart } from '../lib/ziwei/algorithm';
import {
  buildPalaceInsightDraft,
  buildSiHuaInsightDraft,
  buildStarInsightDraft,
} from '../lib/ziwei/insight-prompts';

const chart = generateChart({
  year: 1987,
  month: 7,
  day: 18,
  hour: 8,
  gender: 'male',
});

describe('紫微待解读对象', () => {
  it('把宫位选择整理为待确认的三方四正提示词', () => {
    const palace = chart.palaces.find(item => item.isMingGong) ?? chart.palaces[0];
    const draft = buildPalaceInsightDraft(palace);

    expect(draft.label).toContain(palace.name);
    expect(draft.prompt).toContain('三方四正联动');
    expect(draft.prompt).toContain('不把阶段信号说成确定事件');
  });

  it('区分星曜所在时间层，不补写未计算的飞化', () => {
    const palace = chart.palaces.find(item => item.stars.some(star => star.type === 'major'))!;
    const star = palace.stars.find(item => item.type === 'major')!;
    const draft = buildStarInsightDraft({ palace, star });

    expect(draft.label).toContain(star.name);
    expect(draft.prompt).toContain('本命星曜');
    expect(draft.prompt).toContain('不补写未计算的自化、飞化');
  });

  it('四化提示保留落宫和时间层边界', () => {
    const star = chart.palaces.flatMap(palace => palace.stars).find(item => item.siHua)!;
    const draft = buildSiHuaInsightDraft(chart, {
      starName: star.name,
      siHua: star.siHua!,
      view: 'liunian',
    });

    expect(draft.label).toBe(`流年 · ${star.name}化${star.siHua}`);
    expect(draft.prompt).toContain('【落宫影响】');
    expect(draft.prompt).toContain('不预测确定事件');
  });
});
