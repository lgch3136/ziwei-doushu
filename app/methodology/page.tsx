import Link from 'next/link';

export const metadata = {
  title: '专业口径与计算边界 · 玄枢',
  description: '公开玄枢紫微斗数与子平八字采用的计算版本、历法规则、已计算项目、未计算项目和资料来源。',
};

const sources = [
  ['iztro 官方仓库', 'https://github.com/SylarLong/iztro'],
  ['iztro 运限文档', 'https://docs.iztro.com/posts/horoscope'],
  ['iztro 古籍校录', 'https://docs.iztro.com/learn/ancientBook'],
  ['lunar-javascript 官方仓库', 'https://github.com/6tail/lunar-javascript'],
  ['6tail 八字干支文档', 'https://6tail.cn/calendar/lunar.ganzhi.html'],
  ['中国哲学书电子化计划', 'https://ctext.org/'],
] as const;

function StatusSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section style={{ padding: '32px 0', borderTop: '1px solid rgba(47,113,136,0.18)' }}>
      <h2 style={{ margin: '0 0 16px', color: 'var(--tx-0)', fontSize: '22px', letterSpacing: '0.06em' }}>{title}</h2>
      <div style={{ color: 'var(--tx-2)', fontSize: '14px', lineHeight: 1.9 }}>{children}</div>
    </section>
  );
}

export default function MethodologyPage() {
  return (
    <main className="mystic-page" style={{ minHeight: '100vh' }}>
      <header className="px-6 py-4 flex items-center justify-between" style={{ borderBottom: '1px solid rgba(47,113,136,0.18)', background: 'color-mix(in srgb, var(--bg-page) 86%, transparent)', backdropFilter: 'blur(18px)' }}>
        <Link href="/" style={{ color: 'var(--ac)', fontSize: '12px', textDecoration: 'none' }}>← 首页</Link>
        <span style={{ color: 'var(--tx-3)', fontSize: '12px', letterSpacing: '0.16em' }}>方法与边界</span>
        <Link href="/library" style={{ color: 'var(--ac)', fontSize: '12px', textDecoration: 'none' }}>资料库 →</Link>
      </header>

      <div className="max-w-4xl mx-auto px-6 py-12">
        <div style={{ marginBottom: '40px' }}>
          <span style={{ color: 'var(--ac)', fontSize: '11px', letterSpacing: '0.16em' }}>2026-07-12 · PROFESSIONAL PROFILE</span>
          <h1 style={{ margin: '10px 0 14px', color: 'var(--tx-0)', fontSize: 'clamp(28px, 5vw, 44px)', letterSpacing: '0.08em' }}>专业口径与计算边界</h1>
          <p style={{ maxWidth: '720px', margin: 0, color: 'var(--tx-2)', fontSize: '14px', lineHeight: 1.9 }}>
            玄枢把“排出了什么、依据是什么、哪些还没算”分开显示。当前定位是口径公开的传统命理研读工具，不宣称能够自动预测具体事件。
          </p>
        </div>

        <StatusSection title="紫微斗数">
          <p><strong style={{ color: 'var(--tx-0)' }}>计算底层：</strong>iztro 2.5.8，当前采用默认三合配置、正月初一换年、闰月十五日分月。</p>
          <p><strong style={{ color: 'var(--tx-0)' }}>已计算：</strong>命身、五行局、十二宫、主辅杂曜、原始庙旺、四套十二神、生年四化，以及大限/流年的宫位、四化与动态曜。</p>
          <p><strong style={{ color: 'var(--tx-0)' }}>当前不算：</strong>小限、流月流日流时、宫干自化、来因宫、格局吉凶评级、事件概率。</p>
          <p><strong style={{ color: 'var(--tx-0)' }}>时间说明：</strong>经度差只换算地方平太阳时，未计均时差；晚子时使用排盘库独立索引，不重复换日。</p>
        </StatusSection>

        <StatusSection title="子平八字">
          <p><strong style={{ color: 'var(--tx-0)' }}>计算底层：</strong>lunar-javascript 1.7.7。年柱按立春，月柱按十二节，日界采用 EightChar sect 1。</p>
          <p><strong style={{ color: 'var(--tx-0)' }}>已计算：</strong>四柱、十神、藏干、十二长生、纳音、旬空、大运交运日期、流年流月及可见合冲刑害破。</p>
          <p><strong style={{ color: 'var(--tx-0)' }}>当前不算：</strong>完整旺衰定级、格局成败、调候用神、喜忌、合化成立、完整真太阳时与跨时区历史规则。</p>
          <p><strong style={{ color: 'var(--tx-0)' }}>数值说明：</strong>五行百分比是原始分布，主题线是规则触发密度；二者都不是喜用、吉凶、财富或健康分数。</p>
        </StatusSection>

        <StatusSection title="资料身份">
          <p>只有标为“原文短摘”的条目可以按短摘引用；“编校摘要”是玄枢的现代整理，不是古籍原句，也不冒充特定老师原话。传本复杂、评注本、OCR 或底本未标的资料会继续显示校勘边界。</p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', marginTop: '16px' }}>
            {sources.map(([label, href]) => (
              <a key={href} href={href} target="_blank" rel="noreferrer" style={{ display: 'inline-flex', alignItems: 'center', minHeight: '44px', padding: '8px 11px', border: '1px solid rgba(47,113,136,0.2)', borderRadius: '6px', color: 'var(--ac)', fontSize: '12px', textDecoration: 'none' }}>{label} ↗</a>
            ))}
          </div>
        </StatusSection>

        <StatusSection title="使用边界">
          <p>命理内容适合作为传统文化学习和自我复盘提示，不构成医疗、法律、投资、婚恋去留或重大人生决策建议。健康相关不推断疾病、器官、寿命、生育、用药或治疗。</p>
        </StatusSection>
      </div>
    </main>
  );
}
