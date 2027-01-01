import { test, expect } from '../../src/fixtures/local';
import { attachNetworkAuditor, blockRequests } from '../../src/web/network-auditor';

test(
  'outbound network audit enforces same-origin isolation and zero asset failures',
  { tag: ['@network', '@security', '@regression'] },
  async ({ page, session, baseURL }, info) => {
    const auditor = attachNetworkAuditor(page);
    try {
      await page.goto('/?session=' + session);
      await page.getByRole('textbox', { name: 'Task title' }).fill('Audited task');
      await page.getByRole('button', { name: 'Add task' }).click();
      await expect(page.getByTestId('task')).toContainText('Audited task');
      await page.getByRole('button', { name: 'Complete Audited task' }).click();
      await expect(page.getByTestId('task')).toContainText('(completed)');

      const allowedOrigin = new URL(baseURL!).origin;
      const result = await auditor.attachEvidence(info, {
        allowedOrigins: [allowedOrigin],
        maxRequests: 25,
      });

      expect(result.violations, `Network audit violations: ${result.violations.join('; ')}`).toEqual([]);
      expect(result.passed).toBe(true);
      expect(result.summary.total).toBeGreaterThanOrEqual(4);
      expect(result.summary.crossOriginCount).toBe(0);
      expect(result.summary.failedCount).toBe(0);
    } finally {
      auditor.stop();
    }
  },
);

test(
  'application degrades gracefully when non-critical stylesheet asset is blocked',
  { tag: ['@network', '@resilience', '@regression'] },
  async ({ page, session, baseURL }, info) => {
    const auditor = attachNetworkAuditor(page);
    const blocker = await blockRequests(page, ['/style.css']);
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    try {
      await page.goto('/?session=' + session);
      await expect(page.getByRole('heading', { name: 'Task Lab' })).toBeVisible();
      await page.getByRole('textbox', { name: 'Task title' }).fill('Degraded mode task');
      await page.getByRole('button', { name: 'Add task' }).click();
      await expect(page.getByTestId('task')).toContainText('Degraded mode task');
      await page.getByRole('button', { name: 'Delete Degraded mode task' }).click();
      await expect(page.getByTestId('task')).toHaveCount(0);

      expect(blocker.blockedUrls.some((u) => u.endsWith('/style.css'))).toBe(true);
      expect(pageErrors).toEqual([]);

      const result = await auditor.attachEvidence(
        info,
        {
          allowedOrigins: [new URL(baseURL!).origin],
          allowFailuresMatching: ['/style.css'],
        },
        'network-degraded-audit',
      );
      expect(result.violations).toEqual([]);
    } finally {
      await blocker.unblock();
      auditor.stop();
    }
  },
);
