import { NextResponse } from 'next/server';
import { readBoundedJson } from '@/lib/ai/request-guard';
import { generateBaziChart } from '@/lib/bazi/algorithm';
import { parseBaziBirthInfo } from '@/lib/bazi/request';
import { findSimilarBaziReferences } from '@/lib/references/bazi-similarity';

export async function POST(req: Request) {
  try {
    const decoded = await readBoundedJson(req, 16_000);
    if (!decoded.ok) return decoded.error;
    const parsed = parseBaziBirthInfo(decoded.value);
    if ('error' in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
    const chart = generateBaziChart(parsed.birthInfo);
    return NextResponse.json({
      ...chart,
      similarCases: findSimilarBaziReferences(chart),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : '八字排盘失败';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
