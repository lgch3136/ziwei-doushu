import { NextResponse } from 'next/server';
import { readBoundedJson } from '@/lib/ai/request-guard';
import { generateBaziChart } from '@/lib/bazi/algorithm';
import { parseBaziBirthInfo } from '@/lib/bazi/request';
import {
  findSimilarBaziReferences,
  getBaziSimilarityCoverage,
  type BaziSimilarityMode,
} from '@/lib/references/bazi-similarity';
import type { BaziReferenceSearchResponse } from '@/lib/references/search-types';

const MODES = new Set<BaziSimilarityMode>(['overall', 'day-master', 'day-pillar', 'month-branch']);

export async function POST(request: Request) {
  try {
    const decoded = await readBoundedJson(request, 16_000);
    if (!decoded.ok) return decoded.error;
    const source = decoded.value && typeof decoded.value === 'object' && !Array.isArray(decoded.value)
      ? decoded.value as Record<string, unknown>
      : {};
    const parsed = parseBaziBirthInfo(source);
    if ('error' in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
    const requestedMode = typeof source.mode === 'string' ? source.mode : 'overall';
    const mode: BaziSimilarityMode = MODES.has(requestedMode as BaziSimilarityMode)
      ? requestedMode as BaziSimilarityMode
      : 'overall';
    const chart = generateBaziChart(parsed.birthInfo);
    const response: BaziReferenceSearchResponse = {
      mode,
      coverage: getBaziSimilarityCoverage(chart),
      target: {
        pillars: chart.pillars.map(pillar => ({
          key: pillar.key,
          label: pillar.label,
          ganZhi: pillar.ganZhi,
          tenGodStem: pillar.tenGodStem,
          tenGodBranch: pillar.tenGodBranch,
        })),
        dayMaster: {
          stem: chart.dayMaster.stem,
          element: chart.dayMaster.element,
          title: chart.dayMaster.title,
        },
        monthCommand: {
          branch: chart.structureEvidence.monthCommand.branch,
          mainTenGod: chart.structureEvidence.monthCommand.mainTenGod,
          season: chart.structureEvidence.monthCommand.season,
        },
        elements: chart.elements.map(item => ({ name: item.name, percent: item.percent })),
        unknownTime: Boolean(chart.birthInfo.unknownTime),
      },
      matches: findSimilarBaziReferences(chart, { mode, limit: 6 }),
    };
    return NextResponse.json(response);
  } catch (error) {
    const message = error instanceof Error ? error.message : '命例检索暂时不可用';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
