import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluatePreconditionResult } from '../../src/api/hybrid-gate.ts';
import { evaluateCwvBudgets } from '../../src/web/cwv.ts';
import { evaluateNetworkAudit } from '../../src/web/network-auditor.ts';
import { DEFAULT_FORBIDDEN_HEADERS, evaluateHeaderHygiene } from '../../src/api/http-hygiene.ts';
import { getViewportByName, RESPONSIVE_VIEWPORTS } from '../../src/config/viewports.ts';

test('hybrid gate evaluator passes valid status, latency, headers and body', () => {
  const result = evaluatePreconditionResult(
    {
      path: '/health',
      expectedStatus: [200, 204],
      maxLatencyMs: 500,
      requiredHeaders: { 'Content-Type': 'application/json', 'x-frame-options': /^DENY$/ },
      forbiddenHeaders: DEFAULT_FORBIDDEN_HEADERS,
      bodyContains: ['"status":"ok"', /ok/],
    },
    {
      status: 200,
      latencyMs: 42,
      headers: { 'content-type': 'application/json; charset=utf-8', 'x-frame-options': 'DENY' },
      bodyText: '{"status":"ok"}',
    },
  );
  assert.equal(result.passed, true);
  assert.deepEqual(result.failures, []);
});

test('hybrid gate evaluator fails closed on status, latency, leaked header and missing body match', () => {
  const result = evaluatePreconditionResult(
    {
      path: '/api/items',
      expectedStatus: 200,
      maxLatencyMs: 100,
      requiredHeaders: { 'x-content-type-options': 'nosniff' },
      forbiddenHeaders: ['x-powered-by'],
      bodyContains: ['expected-marker'],
    },
    {
      status: 503,
      latencyMs: 250,
      headers: { 'x-powered-by': 'Express' },
      bodyText: 'unavailable',
    },
  );
  assert.equal(result.passed, false);
  assert.equal(result.failures.length, 5);
});

test('CWV evaluator enforces budgets and fails closed when required CWV entries are missing', () => {
  const base = {
    browserName: 'chromium',
    url: 'http://127.0.0.1:4173/',
    ttfbMs: 12,
    domContentLoadedMs: 85,
    loadEventMs: 120,
    lcpMs: 95,
    cls: 0.01,
    resourceCount: 3,
    transferBytes: 4096,
    lcpSupported: true,
    clsSupported: true,
  };
  const ok = evaluateCwvBudgets(base, {
    maxTtfbMs: 500,
    maxDomContentLoadedMs: 1500,
    maxLoadEventMs: 2000,
    maxLcpMs: 2500,
    maxCls: 0.1,
    maxTransferBytes: 50_000,
    maxResourceCount: 10,
    requireCwvEntries: true,
  });
  assert.equal(ok.passed, true);

  const missingOnChromium = evaluateCwvBudgets(
    { ...base, lcpMs: null, cls: null, lcpSupported: false, clsSupported: false },
    { maxLcpMs: 2500, maxCls: 0.1, requireCwvEntries: true },
  );
  assert.equal(missingOnChromium.passed, false);
  assert.equal(missingOnChromium.violations.length, 2);

  const missingOnWebkit = evaluateCwvBudgets(
    { ...base, browserName: 'webkit', lcpMs: null, cls: null, lcpSupported: false, clsSupported: false },
    { maxTtfbMs: 500, maxLcpMs: 2500, maxCls: 0.1, requireCwvEntries: false },
  );
  assert.equal(missingOnWebkit.passed, true);

  const breached = evaluateCwvBudgets(
    { ...base, ttfbMs: 900, lcpMs: 3100, cls: 0.25, transferBytes: 900_000, resourceCount: 40 },
    { maxTtfbMs: 500, maxLcpMs: 2500, maxCls: 0.1, maxTransferBytes: 500_000, maxResourceCount: 25 },
  );
  assert.equal(breached.passed, false);
  assert.equal(breached.violations.length, 5);
});

test('network auditor flags unexpected egress, mixed content, failed assets and honours explicit allow-list', () => {
  const events = [
    { url: 'https://app.example/', method: 'GET', resourceType: 'document', status: 200, failureText: null, origin: 'https://app.example', protocol: 'https:' },
    { url: 'https://app.example/style.css', method: 'GET', resourceType: 'stylesheet', status: null, failureText: 'blockedbyclient', origin: 'https://app.example', protocol: 'https:' },
    { url: 'http://tracker.evil/pixel.gif', method: 'GET', resourceType: 'image', status: 500, failureText: null, origin: 'http://tracker.evil', protocol: 'http:' },
  ];
  const strict = evaluateNetworkAudit(events, {
    allowedOrigins: ['https://app.example'],
    requireHttps: true,
    maxRequests: 2,
  });
  assert.equal(strict.passed, false);
  assert.equal(strict.summary.failedCount, 2);
  assert.equal(strict.summary.crossOriginCount, 1);
  assert.equal(strict.summary.insecureCount, 1);

  const degradedOnly = evaluateNetworkAudit(events.slice(0, 2), {
    allowedOrigins: ['https://app.example'],
    requireHttps: true,
    allowFailuresMatching: ['/style.css'],
  });
  assert.equal(degradedOnly.passed, true);
});

test('header hygiene detects missing required headers, mismatched values and technology-leaking headers', () => {
  const clean = evaluateHeaderHygiene(
    { 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY' },
    { required: { 'x-content-type-options': 'nosniff', 'x-frame-options': /^DENY$/ } },
  );
  assert.equal(clean.passed, true);

  const leaky = evaluateHeaderHygiene(
    { 'x-frame-options': 'SAMEORIGIN', 'x-powered-by': 'Next.js', server: 'nginx/1.25' },
    { required: { 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY' } },
  );
  assert.equal(leaky.passed, false);
  assert.deepEqual(leaky.missing, ['x-content-type-options']);
  assert.equal(leaky.mismatched.length, 1);
  assert.equal(leaky.leaked.length, 2);
});

test('responsive viewport matrix defines 6 distinct mobile, tablet and desktop breakpoints', () => {
  assert.equal(RESPONSIVE_VIEWPORTS.length, 6);
  const names = new Set(RESPONSIVE_VIEWPORTS.map((v) => v.name));
  assert.equal(names.size, 6);
  const classes = new Set(RESPONSIVE_VIEWPORTS.map((v) => v.deviceClass));
  assert.deepEqual([...classes].sort(), ['desktop', 'mobile', 'tablet']);
  for (const vp of RESPONSIVE_VIEWPORTS) {
    assert.ok(vp.width >= 320 && vp.height >= 320);
  }
  assert.equal(getViewportByName('desktop').width, 1280);
  assert.throws(() => getViewportByName('unknown-vp'));
});
