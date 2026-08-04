# 工程维护事件与验证记录

- 会话模板：`engineering-maintenance`
- 日期：2026-07-25
- 范围：生产环境 DeepSeek 返回模板、未实际接入 V4 Pro

## 任务与责任

| 任务 | 责任 | 状态 |
| --- | --- | --- |
| 核对生产配置、响应头和错误日志 | 总控协调员 | 完成 |
| 查证 DeepSeek 当前模型标识与请求参数 | 工程执行员 | 完成 |
| 实现 V4 Pro 请求、推理心跳和输出解析 | 工程执行员 | 完成 |
| 本地及服务器旁路验证、发布和回退准备 | 总控协调员 + 安全审校员 | 完成 |

## 根因与证据

1. 生产 `.env.local` 仍配置 `DEEPSEEK_MODEL=deepseek-chat`。
2. DeepSeek 已于北京时间 2026-07-24 23:59 下线旧模型标识；生产错误日志明确返回仅支持 `deepseek-v4-pro` 或 `deepseek-v4-flash`。
3. 应用捕获上游 400 后按设计降级到本地解读，响应头为 `X-AI-Provider: local-fallback`、`X-AI-Model: local-reading`、`X-AI-Degraded-Reason: provider-error`，因此用户看到的是结构固定的本地模板。
4. 用生产账号访问官方 `/v1/models`，实际可用模型包含 `deepseek-v4-pro`；直接调用该模型成功。
5. V4 Pro 的思考过程会占用输出预算。过小的 `max_tokens` 可能只有推理而没有最终正文，因此生产预算调整为 8192。

官方依据：

- [DeepSeek API 快速开始](https://api-docs.deepseek.com/)
- [DeepSeek 模型与计费说明](https://api-docs.deepseek.com/zh-cn/quick_start/pricing/)
- [DeepSeek 模型列表接口](https://api-docs.deepseek.com/api/list-models)

## 修复

1. DeepSeek 默认模型和生产配置统一为 `deepseek-v4-pro`。
2. V4 请求显式发送 `thinking: { type: "enabled" }` 与 `reasoning_effort: "high"`。
3. V4 默认输出预算设为 8192，并支持 `DEEPSEEK_MAX_TOKENS` 配置，范围限制为 2048–32768。
4. 流解析区分 `reasoning_content` 与最终 `content`：内部推理不传给浏览器，思考期间每两秒最多发送一次 SSE 注释心跳。
5. 继续沿用 2026-07-24 的修复：上游返回响应头后取消连接阶段超时，避免长回答在 12 秒处被终止。
6. 模型选择文案改为 `DeepSeek V4 Pro · 高`。
7. 生产代码与本地界面仍有版本差异，本次只发布双方共有的模型适配文件，没有混入未整体发布的界面模块。

## 验证结果

- 专项测试：2 个测试文件、33 项测试通过。
- 全量测试：15 个测试文件、98 项测试通过。
- TypeScript：通过。
- 本地生产构建：Next.js 15.5.19 编译、类型检查及 236 个静态页面生成通过。
- 本地真实 V4 Pro：HTTP 200，32.169 秒，响应头为 `deepseek / deepseek-v4-pro`，正文 1076 字并完整收到 `[DONE]`。
- 服务器旁路构建：通过，236 个静态页面生成成功。
- 旁路紫微：HTTP 200，正文 1262 字，9 次思考心跳，完整收到 `[DONE]`，无内部推理泄露。
- 旁路八字：HTTP 200，正文 2070 字，2 次思考心跳，完整收到 `[DONE]`，无内部推理泄露。
- 正式公网紫微：HTTP 200，正文 2651 字，响应头为 `deepseek / deepseek-v4-pro`，完整收到 `[DONE]`。
- 正式公网八字：HTTP 200，正文 2031 字，响应头为 `deepseek / deepseek-v4-pro`，完整收到 `[DONE]`。
- 两个正式接口均无 `X-AI-Degraded-Reason`，返回内容包含实际盘面宫位、星曜、日主、月令、大运和流年依据，不是本地回退模板。
- 发布后 PM2 `ziwei-doushu` 在线；错误日志最后修改时间为 2026-07-25 08:10:47，早于本次 08:31 发布，公网验收未新增错误。

## 发布与回退

- 当前版本：`/opt/ziwei-doushu`
- 回退版本：`/opt/ziwei-doushu.backup-20260725-0821`
- 进程：PM2 `ziwei-doushu`
- 对外入口：`http://101.34.72.140`

## 残余风险

- V4 Pro 高推理的首段正文会比旧模型慢，当前用 SSE 心跳维持连接；界面应继续显示明确的“正在推演”状态。
- 生产仍通过 IP 上的 HTTP 提供服务。账号、支付和隐私数据正式上线前必须配置域名与 HTTPS。
- 服务器源码落后于本地工作区的部分界面模块，后续完整发布应建立单一、可追踪的发布基线。
