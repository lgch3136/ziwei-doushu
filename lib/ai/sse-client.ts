export function shouldFlushAssistantText(nextText: string, shownText: string, force = false) {
  if (force) return nextText !== shownText;
  const pending = nextText.slice(shownText.length);
  if (pending.length >= 32) return true;
  return /[。！？；：\n]$/.test(nextText.trimEnd());
}

export async function readTextEventStream(
  stream: ReadableStream<Uint8Array>,
  onText: (text: string) => void,
) {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finished = false;

  const processEvent = (event: string) => {
    const data = event
      .split(/\r?\n/)
      .filter(line => line.startsWith('data:'))
      .map(line => line.slice(5).replace(/^ /, ''))
      .join('\n')
      .trim();
    if (!data) return;
    if (data === '[DONE]') {
      finished = true;
      return;
    }
    try {
      const parsed = JSON.parse(data);
      const delta = parsed.delta?.text ?? '';
      if (delta) onText(delta);
    } catch {
      // Providers can emit keep-alive text; ignore non-JSON chunks.
    }
  };

  while (!finished) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const events = buffer.split(/\r?\n\r?\n/);
    buffer = events.pop() ?? '';

    for (const event of events) {
      processEvent(event);
      if (finished) break;
    }
  }

  buffer += decoder.decode();
  if (!finished && buffer.trim()) processEvent(buffer);
}
