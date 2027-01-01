import type { APIRequestContext, TestInfo } from '@playwright/test';

export interface ApiPrecondition {
  path: string;
  method?: 'GET' | 'HEAD' | 'POST';
  headers?: Record<string, string>;
  data?: unknown;
  expectedStatus?: number | number[];
  maxLatencyMs?: number;
  requiredHeaders?: Record<string, string | RegExp>;
  forbiddenHeaders?: readonly string[];
  bodyContains?: Array<string | RegExp>;
  maxRedirects?: number;
}

export interface PreconditionEvaluationInput {
  status: number;
  latencyMs: number;
  headers: Record<string, string>;
  bodyText: string;
}

export interface PreconditionEvaluation {
  passed: boolean;
  failures: string[];
}

export interface PreconditionCheckResult {
  path: string;
  method: 'GET' | 'HEAD' | 'POST';
  status: number;
  latencyMs: number;
  passed: boolean;
  failures: string[];
  headers: Record<string, string>;
}

export interface HybridGateReport {
  ok: boolean;
  totalDurationMs: number;
  results: PreconditionCheckResult[];
}

const SENSITIVE_HEADERS = new Set(['authorization', 'cookie', 'set-cookie', 'x-api-key']);

function normalizeHeaders(headers: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) out[k.toLowerCase()] = v;
  return out;
}

function sanitizeHeaders(headers: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) {
    const lower = k.toLowerCase();
    out[lower] = SENSITIVE_HEADERS.has(lower) ? '[redacted]' : v;
  }
  return out;
}

/** Pure, deterministic evaluator for a single HTTP precondition check. */
export function evaluatePreconditionResult(
  spec: ApiPrecondition,
  observed: PreconditionEvaluationInput,
): PreconditionEvaluation {
  const failures: string[] = [];
  const expected = spec.expectedStatus ?? 200;
  const allowedStatuses = Array.isArray(expected) ? expected : [expected];
  if (!allowedStatuses.includes(observed.status)) {
    failures.push(`status ${observed.status} not in [${allowedStatuses.join(', ')}]`);
  }
  if (spec.maxLatencyMs !== undefined && observed.latencyMs > spec.maxLatencyMs) {
    failures.push(`latency ${observed.latencyMs}ms exceeded budget ${spec.maxLatencyMs}ms`);
  }
  const headers = normalizeHeaders(observed.headers);
  if (spec.requiredHeaders) {
    for (const [rawName, matcher] of Object.entries(spec.requiredHeaders)) {
      const name = rawName.toLowerCase();
      const value = headers[name];
      if (value === undefined) {
        failures.push(`missing required header "${name}"`);
      } else if (typeof matcher === 'string' ? !value.includes(matcher) : !matcher.test(value)) {
        failures.push(`header "${name}" value "${value}" did not match ${String(matcher)}`);
      }
    }
  }
  if (spec.forbiddenHeaders) {
    for (const rawName of spec.forbiddenHeaders) {
      const name = rawName.toLowerCase();
      if (headers[name] !== undefined) {
        failures.push(`forbidden header "${name}" was exposed`);
      }
    }
  }
  if (spec.bodyContains) {
    for (const matcher of spec.bodyContains) {
      const matched = typeof matcher === 'string' ? observed.bodyText.includes(matcher) : matcher.test(observed.bodyText);
      if (!matched) failures.push(`response body did not match ${String(matcher)}`);
    }
  }
  return { passed: failures.length === 0, failures };
}

/** Runs HTTP preconditions with bounded concurrency so UI tests fail fast on backend/route failures. */
export async function verifyApiPreconditions(
  request: APIRequestContext,
  checks: readonly ApiPrecondition[],
  options: { defaultHeaders?: Record<string, string>; concurrency?: number; testInfo?: TestInfo } = {},
): Promise<HybridGateReport> {
  if (!checks.length) {
    throw new Error('verifyApiPreconditions requires at least one check');
  }
  const concurrency = Math.max(1, Math.min(options.concurrency ?? 4, checks.length));
  const results = new Array<PreconditionCheckResult>(checks.length);
  const startedAll = Date.now();
  let cursor = 0;

  async function worker(): Promise<void> {
    while (cursor < checks.length) {
      const index = cursor++;
      const spec = checks[index];
      const method = spec.method ?? 'GET';
      const reqHeaders = { ...options.defaultHeaders, ...spec.headers };
      const maxRedirects = spec.maxRedirects ?? 0;
      const started = Date.now();
      const response =
        method === 'POST'
          ? await request.post(spec.path, { headers: reqHeaders, data: spec.data, maxRedirects })
          : method === 'HEAD'
            ? await request.head(spec.path, { headers: reqHeaders, maxRedirects })
            : await request.get(spec.path, { headers: reqHeaders, maxRedirects });
      const latencyMs = Date.now() - started;
      const bodyText = method === 'HEAD' ? '' : await response.text();
      const rawHeaders = response.headers();
      const evaluation = evaluatePreconditionResult(spec, {
        status: response.status(),
        latencyMs,
        headers: rawHeaders,
        bodyText,
      });
      results[index] = {
        path: spec.path,
        method,
        status: response.status(),
        latencyMs,
        passed: evaluation.passed,
        failures: evaluation.failures,
        headers: sanitizeHeaders(rawHeaders),
      };
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  const report: HybridGateReport = {
    ok: results.every((r) => r.passed),
    totalDurationMs: Date.now() - startedAll,
    results,
  };
  if (options.testInfo) {
    await options.testInfo.attach('hybrid-api-gate', {
      body: JSON.stringify(report, null, 2),
      contentType: 'application/json',
    });
  }
  return report;
}

/** Fail-fast gate: verifies all API preconditions and throws with diagnostics before opening the browser. */
export async function assertApiPreconditions(
  request: APIRequestContext,
  checks: readonly ApiPrecondition[],
  options: { defaultHeaders?: Record<string, string>; concurrency?: number; testInfo?: TestInfo } = {},
): Promise<HybridGateReport> {
  const report = await verifyApiPreconditions(request, checks, options);
  if (!report.ok) {
    const details = report.results
      .filter((r) => !r.passed)
      .map((r) => `${r.method} ${r.path}: ${r.failures.join('; ')}`)
      .join(' | ');
    throw new Error(`Hybrid API precondition gate failed: ${details}`);
  }
  return report;
}
