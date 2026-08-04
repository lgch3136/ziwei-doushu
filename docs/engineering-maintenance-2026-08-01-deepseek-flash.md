# DeepSeek V4 Flash 切换事件与验证记录

- 会话模板：`engineering-maintenance`
- 日期：2026-08-01
- 范围：本地 DeepSeek 选项与生产默认模型切换

## 任务与责任

| 任务 | 责任 | 状态 |
| --- | --- | --- |
| 核实官方模型标识、能力和请求参数 | 总控协调员 | 完成 |
| 更新本地模型配置、默认值与界面文案 | 工程执行员 | 完成 |
| 候选环境构建并验证紫微、八字真实流式请求 | 工程执行员 | 完成 |
| 检查截断、降级、思考内容泄露与回滚边界 | 安全审校员 | 完成 |
| 切换生产进程并完成公网回归 | 总控协调员 + 工程执行员 | 完成 |

## 官方依据

1. DeepSeek 官方模型列表提供 `deepseek-v4-flash` 与 `deepseek-v4-pro`。
2. V4 Flash 支持思考模式与 `reasoning_effort`，定位为速度和成本更优的 V4 模型。
3. 本次保持 `reasoning_effort=high`，兼顾现有命理解读深度与 Flash 的响应效率。

参考：

- [DeepSeek 模型与价格](https://api-docs.deepseek.com/zh-cn/quick_start/pricing/)
- [DeepSeek 模型列表 API](https://api-docs.deepseek.com/api/list-models)
- [DeepSeek 对话补全 API](https://api-docs.deepseek.com/api/create-chat-completion)
- [DeepSeek V4 发布说明](https://api-docs.deepseek.com/zh-cn/news/news260424)

## 实现

1. 本地 `.env.local` 的 DeepSeek 模型改为 `deepseek-v4-flash`，思考强度保持 `high`。
2. `lib/ai/openai-compatible.ts` 的 DeepSeek 回退模型改为 Flash，V4 默认输出预算由 8192 提高到 16384。
3. `lib/ai/provider-options.ts` 与 `components/InsightPanel.tsx` 的用户可见名称改为 `DeepSeek V4 Flash`，并保留历史 Pro 响应名称的兼容显示。
4. `.env.example` 与 AI 单元测试同步更新，防止新环境重新落回旧模型或旧预算。
5. 生产环境默认提供商保持 DeepSeek，模型切换为 `deepseek-v4-flash`；生产源码与本地工作区存在版本差异，因此只旁路发布模型适配文件和运行配置，未覆盖其他在途页面改动。

## 验证结果

- 官方 `/v1/models`：生产密钥可见 `deepseek-v4-flash` 与 `deepseek-v4-pro`。
- AI 单元测试：14 项通过。
- 全量测试：15 个测试文件、99 项测试全部通过。
- TypeScript 类型检查：通过。
- Next.js 生产构建：通过，共生成 236 个静态页面。
- 本地服务：PID 27807 在线，`http://localhost:3000` 返回 HTTP 200。
- 候选环境八字请求：HTTP 200，模型响应头为 `deepseek-v4-flash`，正文 1715 字符，正常收到 `[DONE]`。
- 候选环境紫微请求：HTTP 200，模型响应头为 `deepseek-v4-flash`，正文 1372 字符，正常收到 `[DONE]`。
- 公网八字请求：HTTP 200，模型响应头为 `deepseek-v4-flash`，正文 1315 字符，无降级头、无思考内容泄露、结尾完整。
- 公网紫微请求：HTTP 200，模型响应头为 `deepseek-v4-flash`，正文 988 字符，无降级头、无思考内容泄露、结尾完整。
- 生产首页：`http://101.34.72.140` 返回 HTTP 200；PM2 进程 `ziwei-doushu` 在线。
- 生产编译产物：紫微页面及 AI 接口均包含 `DeepSeek V4 Flash` 文案。

## 发现与修正

第一轮候选环境使用 8192 输出 token。紫微解读完整，但八字高强度思考消耗了较多预算，正文在句中结束。正式发布前将 V4 输出预算提高到 16384，并重新完成候选与公网双接口验证，因此未将截断版本投入生产。

## 发布与回滚

- 生产目录：`/opt/ziwei-doushu`
- 发布前备份：`/opt/ziwei-doushu.backup-20260801-1900-flash`
- 生产进程：PM2 `ziwei-doushu`
- 发布方式：独立候选目录构建与真实请求验收，通过后原子切换；切换脚本包含失败自动回滚。

## 残余风险

- Flash 高强度思考的实测总耗时随命盘复杂度波动约 29 至 153 秒；SSE 心跳可维持连接，但复杂问题仍可能等待较久。
- Flash 官方定位更偏速度与经济性，世界知识能力可能弱于 Pro。命理解释继续依赖站内结构化命盘和古籍摘录，不能把模型常识当作排盘事实。
- 本地启动应用仍默认使用 Codex；用户在本地选择 DeepSeek 时使用本次更新后的 V4 Flash。生产环境默认直接使用 DeepSeek V4 Flash。
