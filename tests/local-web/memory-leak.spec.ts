import { test, expect } from '../../src/fixtures/local';

test(
  'repeated task lifecycle mutations do not leak DOM nodes or raise console/page errors',
  { tag: ['@memory', '@performance', '@regression'] },
  async ({ page, session }, info) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.goto('/?session=' + session);
    await expect(page.getByRole('heading', { name: 'Task Lab' })).toBeVisible();

    const sampleMetrics = () =>
      page.evaluate(() => {
        const mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
        return {
          domNodes: document.querySelectorAll('*').length,
          taskItems: document.querySelectorAll('[data-testid="task"]').length,
          usedJSHeapSize: mem?.usedJSHeapSize ?? null,
        };
      });

    const baseline = await sampleMetrics();
    const cycles = 25;

    for (let i = 0; i < cycles; i++) {
      const title = `Cycle ${i}`;
      await page.getByRole('textbox', { name: 'Task title' }).fill(title);
      await page.getByRole('button', { name: 'Add task' }).click();
      await expect(page.getByTestId('task')).toHaveCount(1);
      await page.getByRole('button', { name: 'Complete ' + title }).click();
      await expect(page.getByTestId('task')).toContainText('(completed)');
      await page.getByRole('button', { name: 'Delete ' + title }).click();
      await expect(page.getByTestId('task')).toHaveCount(0);
    }

    const after = await sampleMetrics();
    const domDelta = after.domNodes - baseline.domNodes;
    const heapDeltaBytes =
      baseline.usedJSHeapSize !== null && after.usedJSHeapSize !== null
        ? after.usedJSHeapSize - baseline.usedJSHeapSize
        : null;

    await info.attach('memory-leak-telemetry', {
      body: JSON.stringify({ cycles, baseline, after, domDelta, heapDeltaBytes }, null, 2),
      contentType: 'application/json',
    });

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
    expect(after.taskItems).toBe(0);
    expect(domDelta).toBeLessThanOrEqual(2);
    if (heapDeltaBytes !== null) {
      // Allow reasonable V8 GC variance while catching unbounded retention (> 15 MB for 25 trivial DOM mutations).
      expect(heapDeltaBytes).toBeLessThan(15 * 1024 * 1024);
    }
  },
);
