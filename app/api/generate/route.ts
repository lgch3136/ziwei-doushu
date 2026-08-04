import { NextResponse } from 'next/server';
import { generateChart } from '@/lib/ziwei/algorithm';
import { readBoundedJson } from '@/lib/ai/request-guard';
import { parseZiweiBirthInfo } from '@/lib/ziwei/request';

export async function POST(req: Request) {
  try {
    const body = await readBoundedJson(req, 16_000);
    if (!body.ok) return body.error;
    const parsed = parseZiweiBirthInfo(body.value);
    if ('error' in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
    return NextResponse.json(generateChart(parsed.birthInfo));
  } catch (error) {
    const message = error instanceof Error ? error.message : '命盘生成失败';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
