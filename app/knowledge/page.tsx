/**
 * /knowledge — 知识库主页
 * 列出 14 主星，每星可看其在 13 宫位的解读
 */

import Link from 'next/link';
import { ALL_STARS, ALL_TOPICS, STAR_TO_SLUG } from '@/lib/seo/knowledge';
import { TOPIC_LABEL } from '@/lib/ziwei/db-analysis';
import KnowledgeNavigator from './KnowledgeNavigator';

export const metadata = {
  title: '紫微斗数知识库 · 14 主星 × 12 宫位及总览',
  description: '汇集 14 主星在 12 宫位及总览主题的结构化资料，整理命盘依据与古籍来源线索，供学习和复核。',
  keywords: ['紫微斗数', '倪海夏', '倪海厦紫微斗数', '紫微斗数全集', '紫微斗数全书', '14 主星', '12 宫位'],
};

export default function KnowledgeHomePage() {
  return (
    <main className="mystic-page" style={{ minHeight: '100vh' }}>
      {/* 顶栏 */}
      <div className="px-6 py-4 flex items-center justify-between"
        style={{ borderBottom: '1px solid rgba(47,113,136,0.18)', background: 'color-mix(in srgb, var(--bg-page) 86%, transparent)', backdropFilter: 'blur(18px)' }}>
        <Link href="/" style={{ fontSize: '12px', color: 'var(--ac)', letterSpacing: '0.3em', textDecoration: 'none' }}>
          ← 首页
        </Link>
        <div style={{ fontSize: '12px', color: 'var(--tx-3)', letterSpacing: '0.2em' }}>
          紫微资料 · 知识库
        </div>
        <Link href="/library" style={{ fontSize: '12px', color: 'var(--ac)', letterSpacing: '0.2em', textDecoration: 'none' }}>
          古籍 →
        </Link>
      </div>

      {/* Hero */}
      <div className="text-center px-6 py-14">
        <div className="flex items-center justify-center gap-3 mb-4">
          <div style={{ height: '1px', width: '48px', background: 'rgba(47,113,136,0.32)' }} />
          <span style={{ fontSize: '11px', color: 'var(--ac)', letterSpacing: 0 }}>KNOWLEDGE BASE</span>
          <div style={{ height: '1px', width: '48px', background: 'rgba(47,113,136,0.32)' }} />
        </div>
        <h1 style={{ fontSize: 'clamp(28px, 4vw, 42px)', fontWeight: 700, color: 'var(--tx-0)', letterSpacing: 0, marginBottom: '12px' }}>
          紫微斗数知识库
        </h1>
        <p style={{ fontSize: '14px', color: 'var(--tx-2)', letterSpacing: '0.08em', maxWidth: '600px', margin: '0 auto', lineHeight: 1.7 }}>
          14 主星 × 12 宫位及总览 = <strong style={{ color: 'var(--ac)' }}>{ALL_STARS.length * ALL_TOPICS.length}</strong> 项专题<br />
          结构化资料整理 · 含来源线索与使用边界
        </p>
      </div>

      {/* 14 主星卡片 */}
      <div className="max-w-5xl mx-auto px-6 pb-20">
        <KnowledgeNavigator
          stars={ALL_STARS.map(name => ({ name, slug: STAR_TO_SLUG[name] }))}
          topics={ALL_TOPICS.map(id => ({ id, label: TOPIC_LABEL[id] }))}
        />
        <div style={{ fontSize: '11px', color: 'var(--tx-3)', letterSpacing: '0.3em', textAlign: 'center', marginBottom: '24px' }}>
          十四主星
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-7 gap-3">
          {ALL_STARS.map(star => (
            <Link
              key={star}
              href={`/knowledge/${STAR_TO_SLUG[star]}/overview`}
              style={{
                display: 'block',
                padding: '14px 10px',
                background: 'var(--bg-card)',
                border: '1px solid rgba(47,113,136,0.18)',
                borderRadius: '8px',
                textDecoration: 'none',
                textAlign: 'center',
                transition: 'all 0.2s',
              }}
              className="hover:shadow-md"
            >
              <div style={{ fontSize: '18px', fontWeight: 700, color: 'var(--tx-0)', letterSpacing: '0.15em' }}>
                {star}
              </div>
            </Link>
          ))}
        </div>
      </div>
    </main>
  );
}
