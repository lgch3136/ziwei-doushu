import BaziPageClient from '@/components/BaziPageClient';
import { redirect } from 'next/navigation';
import { generateBaziChart } from '@/lib/bazi/algorithm';
import { parseBaziBirthInfo } from '@/lib/bazi/request';
import { formToBirthInfo, searchParamsToForm } from '@/lib/ziwei/share';
import type { BaziInsight } from '@/lib/bazi/types';
import type { BirthFormState } from '@/components/BirthForm';
import { getShanghaiDateParts, getShanghaiDateTimeParts } from '@/lib/shared/shanghai-date';
import {
  canonicalizeFamousReference,
  famousReferenceToBirthInfo,
  getFamousReference,
  type FamousReference,
} from '@/lib/references';
import { findSimilarBaziReferences } from '@/lib/references/bazi-similarity';

const BAZI_INSIGHT_IDS: BaziInsight['id'][] = ['temperament', 'career', 'relationship', 'timing'];

interface BaziPageProps {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}

function getSingleParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function toUrlSearchParams(params: Record<string, string | string[] | undefined> | undefined) {
  const next = new URLSearchParams();
  if (!params) return next;
  for (const [key, value] of Object.entries(params)) {
    const single = getSingleParam(value);
    if (single != null) next.set(key, single);
  }
  return next;
}

function normalizeTargetYear(value: string | null | undefined) {
  const parsed = parseInt(value ?? '', 10);
  if (!Number.isInteger(parsed)) return getShanghaiDateParts().year;
  return Math.min(2100, Math.max(1900, parsed));
}

function normalizeTargetMonth(value: string | null | undefined) {
  const parsed = parseInt(value ?? '', 10);
  if (!Number.isInteger(parsed)) return getShanghaiDateParts().month;
  return Math.min(12, Math.max(1, parsed));
}

function normalizeTargetDay(value: string | null | undefined, year: number, month: number) {
  const parsed = parseInt(value ?? '', 10);
  const maxDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (!Number.isInteger(parsed)) return Math.min(getShanghaiDateParts().day, maxDay);
  return Math.min(maxDay, Math.max(1, parsed));
}

function normalizeTargetHour(value: string | null | undefined, fallback: number) {
  const parsed = parseInt(value ?? '', 10);
  return Number.isInteger(parsed) ? Math.min(23, Math.max(0, parsed)) : fallback;
}

function normalizeTargetMinute(value: string | null | undefined, fallback: number) {
  const parsed = parseInt(value ?? '', 10);
  return Number.isInteger(parsed) ? Math.min(59, Math.max(0, parsed)) : fallback;
}

function normalizeInsightId(value: string | null | undefined): BaziInsight['id'] {
  return BAZI_INSIGHT_IDS.find(id => id === value) ?? 'temperament';
}

function referenceToForm(reference: FamousReference): BirthFormState {
  const canonical = canonicalizeFamousReference(reference);
  return {
    name: reference.name,
    year: String(canonical.sourceLocal.year),
    month: String(canonical.sourceLocal.month),
    day: String(canonical.sourceLocal.day),
    clockHour: canonical.sourceLocal.hour === undefined ? '' : String(canonical.sourceLocal.hour),
    clockMinute: canonical.sourceLocal.minute === undefined ? '' : String(canonical.sourceLocal.minute),
    timePrecision: reference.birth.precision === 'rounded' ? 'shichen' : 'clock',
    unknownTime: canonical.unknownTime,
    province: '',
    city: reference.birth.place.label,
    longitude: reference.birth.place.longitude,
    gender: reference.gender,
  };
}

export default async function BaziPage({ searchParams }: BaziPageProps) {
  const resolvedParams = await searchParams;
  const params = toUrlSearchParams(resolvedParams);
  const referenceId = params.get('ref');
  const referenceRevision = parseInt(params.get('revision') ?? '', 10);
  const reference = referenceId
    ? getFamousReference(referenceId, Number.isInteger(referenceRevision) ? referenceRevision : undefined)
    : undefined;
  const formData = reference ? null : searchParamsToForm(params);
  if (!reference && (!formData?.year || (!formData.unknownTime && (!formData.clockHour || !formData.clockMinute)))) {
    redirect('/chart?view=bazi&intent=edit');
  }
  const initialTargetYear = normalizeTargetYear(params.get('ty'));
  const initialTargetMonth = normalizeTargetMonth(params.get('tm'));
  const initialTargetDay = normalizeTargetDay(params.get('td'), initialTargetYear, initialTargetMonth);
  const now = getShanghaiDateTimeParts();
  const initialTargetHour = normalizeTargetHour(params.get('th'), now.hour);
  const initialTargetMinute = normalizeTargetMinute(params.get('tmi'), now.minute);
  const initialInsightId = normalizeInsightId(params.get('insight'));
  let initialForm: BirthFormState | null = null;
  let initialChart = null;

  if (reference) {
    initialForm = referenceToForm(reference);
    const parsed = parseBaziBirthInfo({
      ...famousReferenceToBirthInfo(reference),
      targetYear: initialTargetYear,
      targetMonth: initialTargetMonth,
      targetDay: initialTargetDay,
      targetHour: initialTargetHour,
      targetMinute: initialTargetMinute,
    });
    if ('error' in parsed) redirect('/references');
    const chart = generateBaziChart(parsed.birthInfo);
    initialChart = { ...chart, similarCases: findSimilarBaziReferences(chart) };
  } else if (formData?.year) {
    initialForm = {
      name: '',
      year: '',
      month: '',
      day: '',
      clockHour: '',
      clockMinute: '',
      timePrecision: 'clock',
      unknownTime: false,
      province: '',
      city: '',
      longitude: 120,
      gender: 'male',
      ...formData,
    };
    const birthInfo = formToBirthInfo(initialForm);
    const parsed = parseBaziBirthInfo({
      ...birthInfo,
      unknownTime: initialForm.unknownTime,
      targetYear: initialTargetYear,
      targetMonth: initialTargetMonth,
      targetDay: initialTargetDay,
      targetHour: initialTargetHour,
      targetMinute: initialTargetMinute,
    });
    if ('error' in parsed) redirect('/chart?view=bazi');
    const chart = generateBaziChart(parsed.birthInfo);
    initialChart = { ...chart, similarCases: findSimilarBaziReferences(chart) };
  }

  return (
    <BaziPageClient
      initialChart={initialChart}
      initialForm={initialForm}
      initialTargetYear={initialTargetYear}
      initialTargetMonth={initialTargetMonth}
      initialTargetDay={initialTargetDay}
      initialTargetHour={initialTargetHour}
      initialTargetMinute={initialTargetMinute}
      initialInsightId={initialInsightId}
    />
  );
}
