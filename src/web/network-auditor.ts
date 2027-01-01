import type { Page, Request, Response, TestInfo } from '@playwright/test';

export interface NetworkEvent {
  url: string;
  method: string;
  resourceType: string;
  status: number | null;
  failureText: string | null;
  origin: string;
  protocol: string;
}

export interface NetworkAuditPolicy {
  /** Allowed URL origins; any request outside this list is flagged as unexpected egress. */
  allowedOrigins?: readonly string[];
  /** When true, flags non-HTTPS http: requests (mixed content / insecure transport). */
  requireHttps?: boolean;
  /** Paths or URL patterns allowed to return >= 400 or fail (e.g. negative tests). */
  allowFailuresMatching?: readonly (string | RegExp)[];
  /** Optional upper bound on total recorded network requests. */
  maxRequests?: number;
}

export interface NetworkAuditResult {
  passed: boolean;
  summary: {
    total: number;
    failedCount: number;
    crossOriginCount: number;
    insecureCount: number;
  };
  violations: string[];
}

function matchesAny(value: string, patterns?: readonly (string | RegExp)[]): boolean {
  if (!patterns?.length) return false;
  return patterns.some((p) => (typeof p === 'string' ? value.includes(p) : p.test(value)));
}

/** Pure, deterministic evaluator for recorded browser network events. */
export function evaluateNetworkAudit(
  events: readonly NetworkEvent[],
  policy: NetworkAuditPolicy,
): NetworkAuditResult {
  const violations: string[] = [];
  let failedCount = 0;
  let crossOriginCount = 0;
  let insecureCount = 0;

  const allowed = policy.allowedOrigins ? new Set(policy.allowedOrigins) : null;

  for (const event of events) {
    const allowedFailure = matchesAny(event.url, policy.allowFailuresMatching);
    const failed = event.failureText !== null || (event.status !== null && event.status >= 400);
    if (failed && !allowedFailure) {
      failedCount++;
      const detail = event.failureText ? `failed (${event.failureText})` : `HTTP ${event.status}`;
      violations.push(`request ${event.method} ${event.url} ${detail}`);
    }

    if (allowed && event.origin !== 'null' && !allowed.has(event.origin)) {
      crossOriginCount++;
      violations.push(`unexpected outbound origin ${event.origin} for ${event.url}`);
    }

    if (policy.requireHttps && event.protocol === 'http:') {
      insecureCount++;
      violations.push(`insecure HTTP request detected: ${event.url}`);
    }
  }

  if (policy.maxRequests !== undefined && events.length > policy.maxRequests) {
    violations.push(`request count ${events.length} exceeded budget ${policy.maxRequests}`);
  }

  return {
    passed: violations.length === 0,
    summary: {
      total: events.length,
      failedCount,
      crossOriginCount,
      insecureCount,
    },
    violations,
  };
}

function parseUrlParts(rawUrl: string): { origin: string; protocol: string } {
  try {
    const parsed = new URL(rawUrl);
    return { origin: parsed.origin, protocol: parsed.protocol };
  } catch {
    return { origin: 'null', protocol: '' };
  }
}

export interface NetworkAuditorHandle {
  readonly events: NetworkEvent[];
  stop(): void;
  evaluate(policy: NetworkAuditPolicy): NetworkAuditResult;
  attachEvidence(testInfo: TestInfo, policy: NetworkAuditPolicy, name?: string): Promise<NetworkAuditResult>;
}

/** Attaches listeners to record all browser responses and failed requests on a Playwright page. */
export function attachNetworkAuditor(page: Page): NetworkAuditorHandle {
  const events: NetworkEvent[] = [];

  const onResponse = (response: Response): void => {
    const req = response.request();
    const url = req.url();
    const { origin, protocol } = parseUrlParts(url);
    events.push({
      url,
      method: req.method(),
      resourceType: req.resourceType(),
      status: response.status(),
      failureText: null,
      origin,
      protocol,
    });
  };

  const onRequestFailed = (req: Request): void => {
    const url = req.url();
    const { origin, protocol } = parseUrlParts(url);
    events.push({
      url,
      method: req.method(),
      resourceType: req.resourceType(),
      status: null,
      failureText: req.failure()?.errorText ?? 'requestfailed',
      origin,
      protocol,
    });
  };

  page.on('response', onResponse);
  page.on('requestfailed', onRequestFailed);

  return {
    events,
    stop() {
      page.off('response', onResponse);
      page.off('requestfailed', onRequestFailed);
    },
    evaluate(policy: NetworkAuditPolicy) {
      return evaluateNetworkAudit(events, policy);
    },
    async attachEvidence(testInfo: TestInfo, policy: NetworkAuditPolicy, name = 'network-audit') {
      const result = evaluateNetworkAudit(events, policy);
      await testInfo.attach(name, {
        body: JSON.stringify({ ...result, events }, null, 2),
        contentType: 'application/json',
      });
      return result;
    },
  };
}

export interface BlockedRouteHandle {
  readonly blockedUrls: string[];
  unblock(): Promise<void>;
}

/**
 * Intercepts and aborts matching URLs/hosts to verify graceful degradation
 * when non-critical assets or third-party scripts are unavailable.
 */
export async function blockRequests(
  page: Page,
  patterns: readonly (string | RegExp)[],
): Promise<BlockedRouteHandle> {
  const blockedUrls: string[] = [];
  const matcher = (url: URL): boolean => {
    const href = url.href;
    return patterns.some((p) => (typeof p === 'string' ? href.includes(p) : p.test(href)));
  };
  await page.route(matcher, async (route) => {
    blockedUrls.push(route.request().url());
    await route.abort('blockedbyclient');
  });
  return {
    blockedUrls,
    async unblock() {
      await page.unroute(matcher);
    },
  };
}
