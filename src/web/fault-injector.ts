import type { Page, Route } from '@playwright/test';

export interface FaultHandle {
  readonly triggeredCount: () => number;
  clear(): Promise<void>;
}

/** Injects deterministic artificial latency on matching requests to verify timeout and loading resilience. */
export async function injectLatency(
  page: Page,
  urlPattern: string | RegExp,
  delayMs: number,
  options: { method?: string } = {},
): Promise<FaultHandle> {
  if (!Number.isFinite(delayMs) || delayMs < 0) {
    throw new Error('injectLatency requires a non-negative delayMs');
  }
  let count = 0;
  const handler = async (route: Route): Promise<void> => {
    if (options.method && route.request().method().toUpperCase() !== options.method.toUpperCase()) {
      await route.continue();
      return;
    }
    count++;
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    await route.continue();
  };
  await page.route(urlPattern, handler);
  return {
    triggeredCount: () => count,
    clear: () => page.unroute(urlPattern, handler),
  };
}

/**
 * Deterministically injects HTTP error responses (e.g. 503, 500, 429) for the first `failCount`
 * matching requests, then allows subsequent retries to reach the real server.
 */
export async function injectTransientHttpError(
  page: Page,
  urlPattern: string | RegExp,
  options: { status: number; failCount: number; method?: string; body?: Record<string, unknown> },
): Promise<FaultHandle> {
  if (!Number.isInteger(options.status) || options.status < 400 || options.status > 599) {
    throw new Error('injectTransientHttpError requires an HTTP 4xx/5xx status');
  }
  if (!Number.isInteger(options.failCount) || options.failCount < 1) {
    throw new Error('injectTransientHttpError requires failCount >= 1');
  }
  let count = 0;
  const handler = async (route: Route): Promise<void> => {
    if (options.method && route.request().method().toUpperCase() !== options.method.toUpperCase()) {
      await route.continue();
      return;
    }
    if (count < options.failCount) {
      count++;
      await route.fulfill({
        status: options.status,
        contentType: 'application/json; charset=utf-8',
        body: JSON.stringify(options.body ?? { error: `Injected HTTP ${options.status}` }),
      });
      return;
    }
    await route.continue();
  };
  await page.route(urlPattern, handler);
  return {
    triggeredCount: () => count,
    clear: () => page.unroute(urlPattern, handler),
  };
}

/** Simulates transport disconnection (`failed`) for matching requests until `clear()` is called. */
export async function injectOffline(
  page: Page,
  urlPattern: string | RegExp,
  options: { method?: string } = {},
): Promise<FaultHandle> {
  let count = 0;
  const handler = async (route: Route): Promise<void> => {
    if (options.method && route.request().method().toUpperCase() !== options.method.toUpperCase()) {
      await route.continue();
      return;
    }
    count++;
    await route.abort('failed');
  };
  await page.route(urlPattern, handler);
  return {
    triggeredCount: () => count,
    clear: () => page.unroute(urlPattern, handler),
  };
}
