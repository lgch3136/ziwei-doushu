const AI_ERROR_MESSAGES: Record<string, string> = {
  'codex-access-required': '这台设备还没有 GPT 使用权限。请在 Mac 上点“玄枢开关”→“复制手机地址”，再用这台设备打开该地址一次。',
  'provider-busy': '上一条智能解读仍在整理中，请稍后再试。',
  'rate-limited': '提问有些频繁，请稍等片刻再试。',
  'same-origin-required': '当前页面不是由玄枢服务直接打开，请从玄枢首页重新进入。',
  'request-too-large': '本次问题内容过长，请缩短后再试。',
};

export function getAiResponseErrorMessage(response: Response, fallback: string) {
  const code = response.headers.get('X-AI-Error') ?? '';
  return AI_ERROR_MESSAGES[code] ?? fallback;
}
