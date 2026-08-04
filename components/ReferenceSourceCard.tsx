import type { FamousReference, FamousEvidenceKind } from '@/lib/references';

const EVIDENCE_LABELS: Record<FamousEvidenceKind, string> = {
  official_record: '出生记录',
  self_report: '本人自述',
  reliable_biography: '可靠传记',
  reliable_date_only: '日期可靠',
  internet_rumor: '网络传闻',
  rectification: '校时反推',
};

export function getReferencePrecisionLabel(reference: FamousReference) {
  if (reference.birth.precision === 'unknown') return '时辰未知';
  if (reference.birth.precision === 'rounded') return `约 ${reference.birth.localTime}`;
  if (reference.birth.precision === 'range') return '时间范围';
  if (reference.birth.precision === 'shichen') return '时辰记录';
  return reference.birth.localTime ?? '时间待核';
}

export default function ReferenceSourceCard({ reference }: { reference: FamousReference }) {
  const primaryEvidence = reference.evidence[0];
  return (
    <article className="reference-source-card">
      <div className="reference-source-head">
        <div>
          <span>{primaryEvidence ? EVIDENCE_LABELS[primaryEvidence.kind] : '来源待核'}</span>
          <strong>{reference.name}</strong>
        </div>
        <em data-status={reference.editorial.status}>{getReferencePrecisionLabel(reference)}</em>
      </div>
      <p>{reference.birth.localDate} · {reference.birth.place.label} · {reference.birth.timeZone}</p>
      <p>{reference.description}</p>
      <details>
        <summary>来源与精度</summary>
        {reference.evidence.map(item => (
          <div key={item.url}>
            <a href={item.url} target="_blank" rel="noreferrer">{item.publisher} · {item.title}</a>
            <p>{item.citationNote}</p>
          </div>
        ))}
        <small>资料版本 {reference.revision} · 复核日期 {reference.editorial.reviewedAt}</small>
      </details>
    </article>
  );
}
