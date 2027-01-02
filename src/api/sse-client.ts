export interface SseEvent<T = unknown> {
  readonly id: string | null;
  readonly event: string;
  readonly rawData: string;
  readonly data: T;
}

/** Pure, deterministic Server-Sent Events (SSE) frame parser supporting multiline data and JSON parsing. */
export function parseSseFrames(raw: string): SseEvent[] {
  const events: SseEvent[] = [];
  const blocks = raw.replace(/\r\n/g, '\n').split('\n\n');

  for (const block of blocks) {
    const trimmed = block.trim();
    if (!trimmed) continue;
    let id: string | null = null;
    let event = 'message';
    const dataLines: string[] = [];

    for (const line of block.split('\n')) {
      if (!line || line.startsWith(':')) continue;
      const colonIdx = line.indexOf(':');
      const field = colonIdx >= 0 ? line.slice(0, colonIdx) : line;
      const value = colonIdx >= 0 ? line.slice(colonIdx + 1).replace(/^ /, '') : '';
      if (field === 'id') id = value;
      else if (field === 'event') event = value;
      else if (field === 'data') dataLines.push(value);
    }

    if (!dataLines.length) continue;
    const rawData = dataLines.join('\n');
    let parsed: unknown = rawData;
    try {
      parsed = JSON.parse(rawData);
    } catch {
      /* keep raw string for non-JSON SSE payloads */
    }
    events.push({ id, event, rawData, data: parsed });
  }

  return events;
}

/** Validates monotonically non-decreasing numeric event IDs across a received SSE stream. */
export function verifyEventSequence(events: readonly SseEvent[]): { ordered: boolean; duplicates: string[] } {
  let prev = -1;
  let ordered = true;
  const seen = new Set<string>();
  const duplicates: string[] = [];

  for (const ev of events) {
    if (ev.id === null) continue;
    if (seen.has(ev.id)) duplicates.push(ev.id);
    seen.add(ev.id);
    const num = Number(ev.id);
    if (Number.isFinite(num)) {
      if (num < prev) ordered = false;
      prev = num;
    }
  }
  return { ordered, duplicates };
}

/**
 * Connects to an SSE endpoint using native `fetch`, collects up to `expectedCount` events
 * (or until `timeoutMs`), and cleanly aborts the stream.
 */
export async function collectSseEvents(
  url: string,
  options: {
    headers?: Record<string, string>;
    expectedCount: number;
    timeoutMs?: number;
    onConnected?: () => Promise<void> | void;
  },
): Promise<{ status: number; contentType: string; events: SseEvent[] }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 5000);
  const events: SseEvent[] = [];
  let triggered = false;
  let buffer = '';

  try {
    const response = await fetch(url, {
      headers: { Accept: 'text/event-stream', ...options.headers },
      signal: controller.signal,
    });
    const contentType = response.headers.get('content-type') ?? '';
    if (!response.ok || !response.body) {
      return { status: response.status, contentType, events };
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();

    while (events.length < options.expectedCount) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');

      const lastBoundary = buffer.lastIndexOf('\n\n');
      if (lastBoundary >= 0) {
        const complete = buffer.slice(0, lastBoundary + 2);
        buffer = buffer.slice(lastBoundary + 2);
        const parsed = parseSseFrames(complete);
        events.push(...parsed);
        if (!triggered && events.some((e) => e.event === 'connected')) {
          triggered = true;
          await options.onConnected?.();
        }
      }
    }

    controller.abort();
    await reader.cancel().catch(() => {});
    return { status: response.status, contentType, events: events.slice(0, options.expectedCount) };
  } catch (err) {
    if ((err as { name?: string })?.name === 'AbortError') {
      return { status: 200, contentType: 'text/event-stream', events };
    }
    throw err;
  } finally {
    clearTimeout(timeout);
  }
}
