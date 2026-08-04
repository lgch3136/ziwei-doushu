import type { Metadata } from 'next';
import './globals.css';
import { ThemeProvider } from '@/components/ThemeProvider';
import { getSiteUrl } from '@/lib/shared/site-url';
import { Analytics } from '@vercel/analytics/next';
import { SpeedInsights } from '@vercel/speed-insights/next';

const SITE_URL = getSiteUrl();

export const metadata: Metadata = {
  title: '玄枢 · 紫微斗数与八字命理工作台',
  description: '面向紫微斗数、子平八字、合盘关系与古籍依据的水墨风命理研究工作台。',
  keywords: '紫微斗数, 八字, 子平八字, 四柱, 大运, 流年, 流月, 倪海夏, 倪海厦, 紫微斗数全集, 紫微斗数全书, 骨髓赋, 命盘, 命理, 14主星, 12宫位',
  metadataBase: new URL(SITE_URL),
  alternates: {
    canonical: '/',
  },
  openGraph: {
    title: '玄枢 · 紫微斗数与八字命理工作台',
    description: '面向紫微斗数、子平八字、合盘关系与古籍依据的水墨风命理研究工作台。',
    url: SITE_URL,
    siteName: '玄枢命理研究',
    locale: 'zh_CN',
    type: 'website',
  },
  // 站长平台验证（拿到 verification code 后填入对应字段，重新部署即可）
  verification: {
    // Google Search Console: 在 https://search.google.com/search-console 添加站点后获取
    google: process.env.NEXT_PUBLIC_GOOGLE_VERIFICATION || undefined,
    // Bing Webmaster Tools: 在 https://www.bing.com/webmasters 添加站点后获取
    other: {
      'msvalidate.01': process.env.NEXT_PUBLIC_BING_VERIFICATION || '',
      // 百度站长（等执照下来后）
      'baidu-site-verification': process.env.NEXT_PUBLIC_BAIDU_VERIFICATION || '',
      // 360 站长（等执照下来后）
      '360-site-verification': process.env.NEXT_PUBLIC_360_VERIFICATION || '',
    },
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN" data-theme="light" suppressHydrationWarning>
      <head>
        <script src="/theme-init.js" />
      </head>
      <body className="min-h-screen">
        <ThemeProvider>
          <a className="skip-link" href="#main-content">跳到主要内容</a>
          <div id="main-content" tabIndex={-1}>{children}</div>
        </ThemeProvider>
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}
