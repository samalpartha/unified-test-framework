import { test, expect } from '../../src/fixtures/local';
import { injectLatency, injectOffline, injectTransientHttpError } from '../../src/web/fault-injector';

test(
  'chaos: application recovers cleanly after deterministic transient HTTP 503 burst',
  { tag: ['@chaos', '@resilience', '@regression'] },
  async ({ page, session, request, headers }) => {
    await page.goto('/?session=' + session);
    const fault = await injectTransientHttpError(page, '**/api/todos', {
      status: 503,
      failCount: 2,
      method: 'POST',
      body: { error: 'Service temporarily unavailable' },
    });

    try {
      await page.getByRole('textbox', { name: 'Task title' }).fill('Chaos retry task');
      await page.getByRole('button', { name: 'Add task' }).click();
      await expect(page.getByRole('status')).toContainText('Service temporarily unavailable');
      await expect(page.getByTestId('task')).toHaveCount(0);

      // Second attempt still hits injected 503
      await page.getByRole('button', { name: 'Add task' }).click();
      await expect(page.getByRole('status')).toContainText('Service temporarily unavailable');
      expect(fault.triggeredCount()).toBe(2);

      // Third attempt passes through to real server and succeeds
      await page.getByRole('button', { name: 'Add task' }).click();
      await expect(page.getByTestId('task')).toContainText('Chaos retry task');

      const list = await request.get('/api/todos', { headers });
      expect(await list.json()).toHaveLength(1);
    } finally {
      await fault.clear();
    }
  },
);

test(
  'chaos: latency injection and offline drop preserve task state invariants on reconnect',
  { tag: ['@chaos', '@resilience', '@regression'] },
  async ({ page, session }) => {
    await page.goto('/?session=' + session);
    const slow = await injectLatency(page, '**/api/todos', 120, { method: 'POST' });
    try {
      await page.getByRole('textbox', { name: 'Task title' }).fill('Latency resilient task');
      await page.getByRole('button', { name: 'Add task' }).click();
      await expect(page.getByTestId('task')).toContainText('Latency resilient task');
      expect(slow.triggeredCount()).toBe(1);
    } finally {
      await slow.clear();
    }

    const offline = await injectOffline(page, '**/api/todos/*', { method: 'DELETE' });
    try {
      await page.getByRole('button', { name: 'Delete Latency resilient task' }).click();
      await expect(page.getByRole('status')).toContainText(/failed|fetch|network/i);
      await expect(page.getByTestId('task')).toHaveCount(1);
      expect(offline.triggeredCount()).toBe(1);
    } finally {
      await offline.clear();
    }

    // Reconnect and confirm clean deletion
    await page.getByRole('button', { name: 'Delete Latency resilient task' }).click();
    await expect(page.getByTestId('task')).toHaveCount(0);
  },
);
