import { test, expect } from '../../src/fixtures/local';
import { DEFAULT_FORBIDDEN_HEADERS } from '../../src/api/http-hygiene';

test(
  'hybrid bulk health gate unlocks UI E2E journey and API post-verification',
  { tag: ['@hybrid', '@e2e_flow', '@integration', '@smoke', '@regression'] },
  async ({ hybridGate, page, request, session, headers }) => {
    const gate = await hybridGate.assert([
      {
        path: '/health',
        expectedStatus: 200,
        maxLatencyMs: 2000,
        requiredHeaders: { 'content-type': 'application/json', 'x-content-type-options': 'nosniff' },
        forbiddenHeaders: DEFAULT_FORBIDDEN_HEADERS,
        bodyContains: ['"status":"ok"'],
      },
      {
        path: '/',
        expectedStatus: 200,
        maxLatencyMs: 2000,
        requiredHeaders: { 'content-type': 'text/html', 'x-frame-options': 'DENY' },
        forbiddenHeaders: DEFAULT_FORBIDDEN_HEADERS,
        bodyContains: ['<title>Task Lab</title>', '/app.js'],
      },
      {
        path: '/app.js',
        expectedStatus: 200,
        maxLatencyMs: 2000,
        requiredHeaders: { 'content-type': 'application/javascript' },
      },
      {
        path: '/style.css',
        expectedStatus: 200,
        maxLatencyMs: 2000,
        requiredHeaders: { 'content-type': 'text/css' },
      },
      {
        path: '/api/todos',
        expectedStatus: 200,
        maxLatencyMs: 2000,
        bodyContains: ['[]'],
      },
    ]);
    expect(gate.ok).toBe(true);
    expect(gate.results).toHaveLength(5);

    await page.goto('/?session=' + session);
    await expect(page.getByRole('heading', { name: 'Task Lab' })).toBeVisible();
    await page.getByRole('textbox', { name: 'Task title' }).fill('Hybrid E2E task');
    await page.getByRole('button', { name: 'Add task' }).click();
    await expect(page.getByTestId('task')).toContainText('Hybrid E2E task');
    await page.getByRole('button', { name: 'Complete Hybrid E2E task' }).click();
    await expect(page.getByTestId('task')).toContainText('(completed)');

    const after = await request.get('/api/todos', { headers });
    expect(after.status()).toBe(200);
    const items = (await after.json()) as Array<{ title: string; status: string }>;
    expect(items).toEqual([expect.objectContaining({ title: 'Hybrid E2E task', status: 'completed' })]);
  },
);

test(
  'hybrid API seed precondition renders in UI and stays synchronized after UI delete',
  { tag: ['@hybrid', '@integration', '@regression'] },
  async ({ hybridGate, page, request, session, headers }) => {
    await hybridGate.assert([
      {
        path: '/api/todos',
        method: 'POST',
        data: { title: 'Seeded by hybrid gate' },
        expectedStatus: 201,
        maxLatencyMs: 2000,
        bodyContains: ['Seeded by hybrid gate'],
      },
    ]);

    await page.goto('/?session=' + session);
    await expect(page.getByTestId('task')).toContainText('Seeded by hybrid gate');
    await page.getByRole('button', { name: 'Delete Seeded by hybrid gate' }).click();
    await expect(page.getByTestId('task')).toHaveCount(0);

    const list = await request.get('/api/todos', { headers });
    expect(list.status()).toBe(200);
    expect(await list.json()).toEqual([]);
  },
);

test(
  'hybrid gate fails fast with diagnostics on broken endpoint before browser work',
  { tag: ['@hybrid', '@negative', '@regression'] },
  async ({ hybridGate }) => {
    const report = await hybridGate.verify([
      { path: '/health', expectedStatus: 200 },
      { path: '/non-existent-route', expectedStatus: 200 },
    ]);
    expect(report.ok).toBe(false);
    expect(report.results[0].passed).toBe(true);
    expect(report.results[1].passed).toBe(false);
    expect(report.results[1].status).toBe(404);
    expect(report.results[1].failures[0]).toContain('404');
  },
);
