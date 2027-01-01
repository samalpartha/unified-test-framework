import type { Page, TestInfo } from '@playwright/test';

export interface CwvMetrics {
  browserName: string;
  url: string;
  ttfbMs: number;
  domContentLoadedMs: number;
  loadEventMs: number;
  lcpMs: number | null;
  cls: number | null;
  resourceCount: number;
  transferBytes: number;
  lcpSupported: boolean;
  clsSupported: boolean;
}

export interface CwvBudget {
  maxTtfbMs?: number;
  maxDomContentLoadedMs?: number;
  maxLoadEventMs?: number;
  maxLcpMs?: number;
  maxCls?: number;
  maxTransferBytes?: number;
  maxResourceCount?: number;
  /** When true, missing LCP/CLS entries fail closed instead of silently passing. */
  requireCwvEntries?: boolean;
}

export interface CwvEvaluation {
  passed: boolean;
  violations: string[];
}

/** Pure, deterministic evaluator for Core Web Vitals and page-weight budgets. */
export function evaluateCwvBudgets(metrics: CwvMetrics, budget: CwvBudget): CwvEvaluation {
  const violations: string[] = [];

  if (budget.maxTtfbMs !== undefined && metrics.ttfbMs > budget.maxTtfbMs) {
    violations.push(`TTFB ${metrics.ttfbMs}ms exceeded budget ${budget.maxTtfbMs}ms`);
  }
  if (budget.maxDomContentLoadedMs !== undefined && metrics.domContentLoadedMs > budget.maxDomContentLoadedMs) {
    violations.push(`DOMContentLoaded ${metrics.domContentLoadedMs}ms exceeded budget ${budget.maxDomContentLoadedMs}ms`);
  }
  if (budget.maxLoadEventMs !== undefined && metrics.loadEventMs > budget.maxLoadEventMs) {
    violations.push(`loadEvent ${metrics.loadEventMs}ms exceeded budget ${budget.maxLoadEventMs}ms`);
  }
  if (budget.maxLcpMs !== undefined) {
    if (metrics.lcpMs === null) {
      if (budget.requireCwvEntries) violations.push('LCP entry was not observed');
    } else if (metrics.lcpMs > budget.maxLcpMs) {
      violations.push(`LCP ${metrics.lcpMs}ms exceeded budget ${budget.maxLcpMs}ms`);
    }
  }
  if (budget.maxCls !== undefined) {
    if (metrics.cls === null) {
      if (budget.requireCwvEntries) violations.push('CLS observer was not supported');
    } else if (metrics.cls > budget.maxCls) {
      violations.push(`CLS ${metrics.cls} exceeded budget ${budget.maxCls}`);
    }
  }
  if (budget.maxTransferBytes !== undefined && metrics.transferBytes > budget.maxTransferBytes) {
    violations.push(`transfer size ${metrics.transferBytes}B exceeded budget ${budget.maxTransferBytes}B`);
  }
  if (budget.maxResourceCount !== undefined && metrics.resourceCount > budget.maxResourceCount) {
    violations.push(`resource count ${metrics.resourceCount} exceeded budget ${budget.maxResourceCount}`);
  }

  return { passed: violations.length === 0, violations };
}

/**
 * Registers browser PerformanceObservers before page scripts execute.
 * Call prior to `page.goto()`. LCP and CLS are natively supported in Chromium.
 */
export async function installCwvObservers(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const state = {
      lcpMs: null as number | null,
      cls: 0,
      lcpSupported: false,
      clsSupported: false,
    };
    const supported = typeof PerformanceObserver !== 'undefined' ? PerformanceObserver.supportedEntryTypes ?? [] : [];
    if (supported.includes('largest-contentful-paint')) {
      state.lcpSupported = true;
      try {
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            state.lcpMs = Math.round(entry.startTime * 100) / 100;
          }
        }).observe({ type: 'largest-contentful-paint', buffered: true });
      } catch {
        state.lcpSupported = false;
      }
    }
    if (supported.includes('layout-shift')) {
      state.clsSupported = true;
      try {
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries() as Array<PerformanceEntry & { hadRecentInput?: boolean; value?: number }>) {
            if (!entry.hadRecentInput && typeof entry.value === 'number') {
              state.cls = Math.round((state.cls + entry.value) * 10000) / 10000;
            }
          }
        }).observe({ type: 'layout-shift', buffered: true });
      } catch {
        state.clsSupported = false;
      }
    }
    (globalThis as unknown as { __utfCwv?: typeof state }).__utfCwv = state;
  });
}

/** Collects navigation timing, resource transfer weight, and observed CWV entries from the page. */
export async function collectCwvMetrics(page: Page, browserName: string, testInfo?: TestInfo): Promise<CwvMetrics> {
  await page.waitForLoadState('load');
  // Flush two animation frames so paint and layout-shift observers settle.
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }),
  );

  const raw = await page.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    const resources = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
    const state = (
      globalThis as unknown as {
        __utfCwv?: { lcpMs: number | null; cls: number; lcpSupported: boolean; clsSupported: boolean };
      }
    ).__utfCwv;

    const round = (n: number): number => Math.max(0, Math.round(n * 100) / 100);
    const navTransfer = nav ? nav.transferSize || nav.encodedBodySize || 0 : 0;
    const resTransfer = resources.reduce((sum, r) => sum + (r.transferSize || r.encodedBodySize || 0), 0);

    return {
      url: location.href,
      ttfbMs: nav ? round(nav.responseStart - nav.requestStart) : 0,
      domContentLoadedMs: nav ? round(nav.domContentLoadedEventEnd - nav.startTime) : 0,
      loadEventMs: nav ? round(nav.loadEventEnd - nav.startTime) : 0,
      lcpMs: state?.lcpSupported ? state.lcpMs : null,
      cls: state?.clsSupported ? state.cls : null,
      lcpSupported: Boolean(state?.lcpSupported),
      clsSupported: Boolean(state?.clsSupported),
      resourceCount: resources.length,
      transferBytes: Math.round(navTransfer + resTransfer),
    };
  });

  const metrics: CwvMetrics = { browserName, ...raw };
  if (testInfo) {
    await testInfo.attach('cwv-metrics', {
      body: JSON.stringify(metrics, null, 2),
      contentType: 'application/json',
    });
  }
  return metrics;
}
