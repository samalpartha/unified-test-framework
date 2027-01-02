import { test, expect } from '../../src/fixtures/local';
import { collectSseEvents, verifyEventSequence } from '../../src/api/sse-client';

test(
  'real-time SSE stream delivers ordered task lifecycle events with strict session isolation',
  { tag: ['@realtime', '@integration', '@security', '@regression'] },
  async ({ request, headers, baseURL }, info) => {
    const otherHeaders = { 'X-Test-Session': 'other-sse-' + headers['X-Test-Session'] };
    const streamUrl = new URL('/api/events', baseURL).href;

    const result = await collectSseEvents(streamUrl, {
      headers,
      expectedCount: 4,
      timeoutMs: 5000,
      async onConnected() {
        // Noise in an unrelated session must never leak into our subscriber stream
        await request.post('/api/todos', { headers: otherHeaders, data: { title: 'Other session noise' } });

        const created = await request.post('/api/todos', { headers, data: { title: 'Realtime SSE task' } });
        expect(created.status()).toBe(201);
        const { id } = (await created.json()) as { id: string };
        expect((await request.patch('/api/todos/' + id, { headers, data: { action: 'complete' } })).status()).toBe(200);
        expect((await request.delete('/api/todos/' + id, { headers })).status()).toBe(200);
      },
    });

    await info.attach('sse-events', {
      body: JSON.stringify(result.events, null, 2),
      contentType: 'application/json',
    });

    expect(result.status).toBe(200);
    expect(result.contentType).toContain('text/event-stream');
    expect(result.events.map((e) => e.event)).toEqual(['connected', 'task.created', 'task.updated', 'task.deleted']);
    expect(JSON.stringify(result.events)).not.toContain('Other session noise');

    const seq = verifyEventSequence(result.events);
    expect(seq.ordered).toBe(true);
    expect(seq.duplicates).toEqual([]);
  },
);

test(
  'SSE Last-Event-ID reconnect replays only missed events without duplication',
  { tag: ['@realtime', '@resilience', '@regression'] },
  async ({ request, headers, baseURL }) => {
    const first = await request.post('/api/todos', { headers, data: { title: 'Event one' } });
    expect(first.status()).toBe(201);
    const second = await request.post('/api/todos', { headers, data: { title: 'Event two' } });
    expect(second.status()).toBe(201);
    const secondItem = (await second.json()) as { id: string };
    expect((await request.patch('/api/todos/' + secondItem.id, { headers, data: { action: 'complete' } })).status()).toBe(200);

    // Reconnect claiming Last-Event-ID: 1 -> should receive connected (0) + missed events 2 and 3 only
    const replayed = await collectSseEvents(new URL('/api/events', baseURL).href, {
      headers: { ...headers, 'Last-Event-ID': '1' },
      expectedCount: 3,
      timeoutMs: 3000,
    });

    expect(replayed.status).toBe(200);
    expect(replayed.events.map((e) => e.id)).toEqual(['0', '2', '3']);
    expect(replayed.events.map((e) => e.event)).toEqual(['connected', 'task.created', 'task.updated']);
    expect(verifyEventSequence(replayed.events)).toEqual({ ordered: true, duplicates: [] });
    expect((await request.post('/api/events', { headers, data: {} })).status()).toBe(405);
  },
);
