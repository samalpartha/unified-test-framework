import { test, expect } from '../../src/fixtures/local';
import { collectCwvMetrics, evaluateCwvBudgets, installCwvObservers } from '../../src/web/cwv';

test(
  'browser Core Web Vitals and page-weight budgets remain within threshold',
  { tag: ['@cwv', '@performance', '@regression'] },
  async ({ page, session, browserName }, info) => {
    await installCwvObservers(page);
    await page.goto('/?session=' + session);
    await expect(page.getByRole('heading', { name: 'Task Lab' })).toBeVisible();

    const metrics = await collectCwvMetrics(page, browserName, info);
    const evaluation = evaluateCwvBudgets(metrics, {
      maxTtfbMs: 1000,
      maxDomContentLoadedMs: 3000,
      maxLoadEventMs: 4000,
      maxLcpMs: 2500,
      maxCls: 0.1,
      maxTransferBytes: 512_000,
      maxResourceCount: 25,
      // Chromium natively emits LCP & CLS entries; other engines report navigation/resource budgets honestly.
      requireCwvEntries: browserName === 'chromium',
    });

    expect(evaluation.violations, `CWV budget violations: ${evaluation.violations.join('; ')}`).toEqual([]);
    expect(evaluation.passed).toBe(true);
    expect(metrics.transferBytes).toBeGreaterThan(0);
    expect(metrics.resourceCount).toBeGreaterThanOrEqual(2);
  },
);
