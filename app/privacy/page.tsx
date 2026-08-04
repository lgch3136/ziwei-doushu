import Link from 'next/link';

export const metadata = { title: '隐私说明 · 玄枢', description: '玄枢隐私与数据使用说明' };

export default function PrivacyPage() {
  return (
    <main className="mystic-page legal-page">
      <header className="legal-header">
        <Link href="/">‹ 返回首页</Link>
        <span>玄枢 · 隐私说明</span>
      </header>

      <article className="legal-content">
        <h1>隐私说明</h1>
        <p className="legal-updated">最后更新：2026年7月</p>

        <h2>1. 当前会用到哪些资料</h2>
        <p>排盘需要公历出生日期、出生时间、性别，以及可选的姓名和出生地。出生地只用于时差校正；姓名只用于区分命例。</p>

        <h2>2. 资料保存在哪里</h2>
        <p>最近命盘、主题和模型偏好主要保存在你当前浏览器的本地存储中。当前版本不提供账号、会员或支付功能，也不会把命盘保存到账号数据库。</p>
        <p>分享链接可能包含出生日期、时间和地点参数。请把它视作个人资料，只发给你信任的人。</p>

        <h2>3. 使用智能解读时会发生什么</h2>
        <p>只有在你主动生成或追问时，系统才会把脱敏后的盘面摘要、必要的结构数据和问题发送给你选择的模型。紫微、八字与合盘智能解读都不会向外部模型发送姓名、出生日期、城市或经度；仍请避免在问题里输入身份证号、联系方式、病历、财务账户等敏感资料。</p>
        <p>选择 GPT-5.6 SOL 时使用本机 Codex 登录状态，并启用高推理强度；选择 DeepSeek 时由本地配置连接对应服务。不同服务的处理规则以各自隐私政策为准。</p>

        <h2>4. 基础访问数据</h2>
        <p>站点可能使用托管平台提供的匿名化访问与性能统计，用来发现页面加载和兼容性问题。这类统计不用于建立个人命理画像。</p>

        <h2>5. 如何清除资料</h2>
        <p>你可以删除页面中的历史命盘，或在浏览器设置中清除本站数据。清除后，本地保存的命盘历史、主题和模型偏好会一并移除。</p>

        <h2>6. 使用边界</h2>
        <p>请尽量不要替他人录入出生资料；确有需要时，应先获得对方同意。玄枢是传统文化研究工具，不应用于医疗、法律、投资或重大人生决定。</p>

        <footer className="legal-footer">
          <Link href="/terms">服务说明</Link>
          <Link href="/">返回首页</Link>
        </footer>
      </article>
    </main>
  );
}
