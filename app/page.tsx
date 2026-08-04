'use client';

import Link from 'next/link';
import { useTheme } from '@/components/ThemeProvider';
import { FAMOUS_REFERENCES } from '@/lib/references';
import { getReferencePrecisionLabel } from '@/components/ReferenceSourceCard';

const CORE_MODULES = [
  {
    href: '/chart',
    mark: '紫',
    title: '紫微排盘',
    tag: '生辰资料',
    desc: '出生信息只录入一次，之后可进入紫微十二宫或八字四柱，不需要在两个页面重复填写。',
    points: ['命宫、身宫、三方四正', '四化、大限、流年与资料来源'],
    cta: '紫微排盘',
    tone: 'ziwei',
  },
  {
    href: '/chart?view=bazi',
    mark: '八',
    title: '八字排盘',
    tag: '四柱岁运',
    desc: '用同一份生辰资料进入四柱盘面，整理日主、十神、藏干、五行气势与大运流年。',
    points: ['四柱排盘与岁运辅助柱', '可继续追问智能解读'],
    cta: '排八字',
    tone: 'bazi',
  },
];

const SUPPORT_MODULES = [
  {
    href: '/methodology',
    mark: '法',
    title: '专业口径',
    tag: '计算边界',
    desc: '查看两套排盘采用的版本、节气与换日规则，以及当前明确未计算的项目。',
  },
  {
    href: '/heming',
    mark: '合',
    title: '双盘合参',
    tag: '关系分析',
    desc: '以命宫、夫妻宫、福德宫为轴，观察感情、合伙与亲子缘分。',
  },
  {
    href: '/library',
    mark: '籍',
    title: '古籍资料',
    tag: '自有资料',
    desc: '查阅《骨髓赋》等已整理篇目、节选与编校状态，并沿来源入口复核。',
  },
  {
    href: '/knowledge',
    mark: '星',
    title: '星曜知识库',
    tag: '专题索引',
    desc: '十四主星、十二宫位、命格主题的专题解读入口。',
  },
  {
    href: '/references',
    mark: '例',
    title: '名人命例',
    tag: '案例参照',
    desc: '按出生记录、可靠传记、约时与未知时辰分级，紫微与八字共用同一份参考资料。',
  },
  {
    href: '#method',
    mark: '研',
    title: '三才研读',
    tag: '方法边界',
    desc: '把历法口径、环境条件与现实行动分层看，不用单一命盘替代现实判断。',
  },
];

const METHOD = [
  ['八字列证据', '先看日主、月令、透藏与根气；五行比例只记原始分布，不替代旺衰喜用判断。'],
  ['紫微定宫位', '再看命宫身宫、三方四正与四化，观察事情落在哪些人生主题。'],
  ['合盘看关系', '把个人盘放入关系场景，区分感情、合作、亲缘的不同关注点。'],
  ['古籍与智能复核', '古籍给边界，智能解读负责组织语言；盘面依据保留在页面里，不把解释做成黑箱。'],
];

function ThemeToggle() {
  const { theme, toggle } = useTheme();
  return (
    <button
      type="button"
      onClick={toggle}
      className="ink-icon-button"
      aria-label="切换明暗主题"
      title="切换明暗主题"
    >
      {theme === 'dark' ? '月' : '日'}
    </button>
  );
}

export default function HomePage() {
  return (
    <main className="ink-site">
      <header className="ink-nav">
        <Link href="/" className="ink-brand" aria-label="返回首页">
          <span className="ink-brand-mark">玄</span>
          <span>
            <strong>玄枢</strong>
            <em>Mingli Workbench</em>
          </span>
        </Link>
        <nav className="ink-nav-links" aria-label="主要导航">
          <Link href="/chart">紫微</Link>
          <Link href="/chart?view=bazi">八字</Link>
          <Link href="/heming">合盘</Link>
          <Link href="/library">古籍</Link>
          <Link href="/knowledge">星曜</Link>
          <Link href="/references">命例</Link>
        </nav>
        <ThemeToggle />
      </header>

      <section className="ink-hero">
        <div className="ink-hero-bg" aria-hidden="true" />
        <div className="ink-hero-inner">
          <div className="ink-hero-copy">
            <span className="ink-kicker">紫微十二宫 · 八字四柱 · 口径公开 · 资料可核</span>
            <h1>玄枢命理工作台</h1>
            <p>
              把紫微斗数、子平八字、合盘关系和古籍资料放在同一个工作台里，让排盘、解读、依据和复核连成一条清楚的路径。
            </p>
            <div className="ink-hero-actions">
              <Link href="/chart" className="ink-button ink-button-primary">紫微排盘</Link>
              <Link href="/chart?view=bazi" className="ink-button ink-button-quiet">八字排盘</Link>
              <Link href="/library" className="ink-hero-text-link">查阅资料来源</Link>
            </div>
          </div>

        </div>
      </section>

      <section className="ink-section">
        <div className="ink-section-head">
          <span>核心入口</span>
          <h2>生辰只填一次，紫微与八字共用同一份资料</h2>
        </div>
        <div className="ink-core-grid">
          {CORE_MODULES.map((item) => (
            <div
              key={item.title}
            >
              <Link href={item.href} className="ink-core-card" data-tone={item.tone}>
                <span className="ink-core-mark">{item.mark}</span>
                <span className="ink-card-tag">{item.tag}</span>
                <h3>{item.title}</h3>
                <p>{item.desc}</p>
                <ul>
                  {item.points.map(point => (
                    <li key={point}>{point}</li>
                  ))}
                </ul>
                <strong>{item.cta}</strong>
              </Link>
            </div>
          ))}
        </div>
        <div className="ink-support-grid" aria-label="辅助功能入口">
          {SUPPORT_MODULES.map((item) => (
            <div
              key={item.title}
            >
              <Link href={item.href} className="ink-module-card">
                <span className="ink-module-mark">{item.mark}</span>
                <span className="ink-card-tag">{item.tag}</span>
                <h3>{item.title}</h3>
                <p>{item.desc}</p>
              </Link>
            </div>
          ))}
        </div>
      </section>

      <section id="method" className="ink-section ink-method">
        <div className="ink-section-head">
          <span>读盘逻辑</span>
          <h2>不是只给结论，而是让每一步能追到依据</h2>
        </div>
        <div className="ink-method-grid">
          {METHOD.map(([title, desc]) => (
            <article key={title}>
              <h3>{title}</h3>
              <p>{desc}</p>
            </article>
          ))}
        </div>
      </section>

      <section id="famous" className="ink-section">
        <div className="ink-section-head">
          <span>命例参照</span>
          <h2>出生资料有来源，时间精度不混写</h2>
        </div>
        <div className="ink-famous-strip">
          {FAMOUS_REFERENCES.slice(0, 6).map(person => (
            <Link
              key={person.id}
              href={`/chart?ref=${person.id}&revision=${person.revision}`}
              className="ink-famous-card"
            >
              <span>{person.categories[0]} · {getReferencePrecisionLabel(person)}</span>
              <strong>{person.name}</strong>
              <p>{person.description}</p>
            </Link>
          ))}
        </div>
        <Link href="/references" className="ink-section-link">查看全部命例</Link>
      </section>

      <footer className="ink-footer">
        <p>紫微斗数与子平八字为传统文化研究工具，结果仅供学习参考，不构成医疗、法律、投资或重大人生决策建议。</p>
        <div>
          <Link href="/privacy">隐私说明</Link>
          <Link href="/terms">服务说明</Link>
        </div>
      </footer>
    </main>
  );
}
