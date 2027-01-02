import test from 'node:test';
import assert from 'node:assert/strict';
import { createOpenApiValidator, loadOpenApiSpec } from '../../src/api/openapi-validator.ts';
import { analyzeFlakeHistory, loadQuarantineManifest, validateQuarantineManifest } from '../../src/quality/flake-tracker.ts';
import { comparePngBuffers, createDiffPngBuffer, decodePng, encodeRgbaPng } from '../../src/web/visual-diff.ts';
import { buildQualityScorecard, formatScorecardMarkdown } from '../../scripts/quality-scorecard.mjs';

function makePng(width, height, rgba) {
  return encodeRgbaPng(width, height, rgba);
}

test('OpenAPI 3.1 validator enforces operations, statuses, content-type and schema drift', () => {
  const validator = createOpenApiValidator(loadOpenApiSpec());
  assert.equal(validator.specVersion, '3.1.0');
  assert.ok(validator.operationCount >= 7);

  const ok = validator.validateResponse({
    method: 'PATCH',
    path: '/api/todos/task-123',
    status: 200,
    contentType: 'application/json; charset=utf-8',
    body: { id: 'task-123', title: 'Valid', status: 'completed' },
  });
  assert.equal(ok.valid, true);
  assert.equal(ok.matchedTemplate, '/api/todos/{id}');

  const drift = validator.validateResponse({
    method: 'GET',
    path: '/health',
    status: 200,
    contentType: 'text/plain',
    body: { status: 'broken', extra: true },
  });
  assert.equal(drift.valid, false);
  assert.ok(drift.errors.length >= 2);

  const undocumented = validator.validateResponse({ method: 'GET', path: '/api/secret', status: 200, body: {} });
  assert.equal(undocumented.valid, false);

  const badStatus = validator.validateResponse({ method: 'GET', path: '/health', status: 500, body: {} });
  assert.equal(badStatus.valid, false);
});

test('Flake tracker computes rates/p95 and enforces time-boxed fail-closed quarantine policy', () => {
  const now = '2027-01-01T12:00:00Z';
  const validManifest = validateQuarantineManifest(
    {
      version: 1,
      entries: [
        { id: 'web::flaky test', reason: 'upstream timing', owner: '@qa', issue: '#42', expiresAt: '2027-02-01T00:00:00Z' },
      ],
    },
    now,
  );
  assert.equal(validManifest.valid, true);
  assert.equal(validManifest.active.length, 1);

  const expiredManifest = validateQuarantineManifest(
    {
      version: 1,
      entries: [
        { id: 'web::old', reason: 'stale', owner: '@qa', issue: '#1', expiresAt: '2026-12-01T00:00:00Z' },
      ],
    },
    now,
  );
  assert.equal(expiredManifest.valid, false);
  assert.equal(expiredManifest.expired.length, 1);

  assert.equal(validateQuarantineManifest(null, now).valid, false);
  assert.equal(validateQuarantineManifest({ version: 2, entries: 'bad' }, now).valid, false);
  assert.equal(
    validateQuarantineManifest(
      {
        version: 1,
        entries: [
          null,
          { id: 'missing-fields' },
          { id: 'bad-date', reason: 'r', owner: '@qa', issue: '#2', expiresAt: 'not-a-date' },
          { id: 'dup', reason: 'r', owner: '@qa', issue: '#3', expiresAt: '2027-03-01T00:00:00Z' },
          { id: 'dup', reason: 'r', owner: '@qa', issue: '#3', expiresAt: '2027-03-01T00:00:00Z' },
        ],
      },
      now,
    ).valid,
    false,
  );
  assert.equal(validateQuarantineManifest(loadQuarantineManifest(), now).valid, true);
  assert.equal(analyzeFlakeHistory([], { nowIso: now }).gate, true);

  const runs = [
    {
      version: 1,
      status: 'passed',
      tests: [
        { id: '1', project: 'web', title: 'stable test', outcome: 'expected', attempts: [{ retry: 0, status: 'passed', durationMs: 100 }] },
        { id: '2', project: 'web', title: 'flaky test', outcome: 'flaky', attempts: [{ retry: 0, status: 'failed', durationMs: 200 }, { retry: 1, status: 'passed', durationMs: 250 }] },
      ],
    },
    {
      version: 1,
      status: 'passed',
      tests: [
        { id: '1', project: 'web', title: 'stable test', outcome: 'expected', attempts: [{ retry: 0, status: 'passed', durationMs: 120 }] },
        { id: '2', project: 'web', title: 'flaky test', outcome: 'expected', attempts: [{ retry: 0, status: 'passed', durationMs: 150 }] },
      ],
    },
  ];

  const unquarantined = analyzeFlakeHistory(runs, { nowIso: now });
  assert.equal(unquarantined.gate, false);
  assert.equal(unquarantined.flakyTests.length, 1);
  assert.equal(unquarantined.flakyTests[0].flakeRate, 0.5);
  assert.equal(unquarantined.slowestTests[0].p95DurationMs, 450);

  const quarantined = analyzeFlakeHistory(runs, {
    nowIso: now,
    quarantine: {
      version: 1,
      entries: [
        { id: 'web::flaky test', reason: 'known timing', owner: '@qa', issue: '#42', expiresAt: '2027-02-01T00:00:00Z' },
      ],
    },
  });
  assert.equal(quarantined.gate, true);
});

test('PNG visual diff compares buffers accurately and detects pixel and dimension changes', () => {
  const red = makePng(2, 2, new Uint8Array([255, 0, 0, 255, 255, 0, 0, 255, 255, 0, 0, 255, 255, 0, 0, 255]));
  const oneChanged = makePng(2, 2, new Uint8Array([255, 0, 0, 255, 0, 255, 0, 255, 255, 0, 0, 255, 255, 0, 0, 255]));
  const bigger = makePng(3, 2, new Uint8Array(3 * 2 * 4).fill(255));

  assert.equal(decodePng(red).width, 2);
  const same = comparePngBuffers(red, red, { maxDiffRatio: 0 });
  assert.equal(same.passed, true);
  assert.equal(same.mismatchedPixels, 0);

  const { result: diff, diffPng } = createDiffPngBuffer(red, oneChanged, { maxDiffRatio: 0.1 });
  assert.equal(diff.passed, false);
  assert.equal(diff.mismatchedPixels, 1);
  assert.equal(diff.diffRatio, 0.25);
  assert.ok(diffPng && decodePng(diffPng).width === 2);

  const dim = createDiffPngBuffer(red, bigger);
  assert.equal(dim.result.passed, false);
  assert.equal(dim.result.dimensionMismatch, true);
  assert.equal(dim.diffPng, null);
  assert.throws(() => decodePng(Buffer.from('not-a-png')));
  assert.throws(() => encodeRgbaPng(0, 2, new Uint8Array(0)));
  assert.throws(() => encodeRgbaPng(2, 2, new Uint8Array(4)));
});

test('Unified Quality Scorecard distinguishes PASS, INCOMPLETE and BLOCKED honestly', () => {
  const incomplete = buildQualityScorecard({});
  assert.equal(incomplete.decision, 'INCOMPLETE');

  const passed = buildQualityScorecard({
    execution: { version: 1, status: 'passed', tests: [{ outcome: 'expected', annotations: [] }] },
    automationCoverage: { gate: true, cleanRun: true, scenarioCoverage: { pct: 100 }, requirementCoverage: { pct: 100 } },
    secretScan: { gate: true, scannedFiles: 130, findings: [] },
    enterprise: { ok: true, passed: 19, total: 19 },
    codeCoverage: { gate: true },
    flakeAnalysis: { gate: true, overallFlakeRate: 0, expiredQuarantines: [], slowestTests: [{ project: 'web', title: 't', p95DurationMs: 120 }] },
  });
  assert.equal(passed.decision, 'PASS');
  assert.ok(formatScorecardMarkdown(passed).includes('Decision: **PASS**'));

  const blocked = buildQualityScorecard({
    execution: { version: 1, status: 'passed', tests: [{ outcome: 'expected', annotations: [{ type: 'locator-healed' }] }] },
    automationCoverage: { gate: false, cleanRun: false },
    secretScan: { gate: true, scannedFiles: 130, findings: [] },
    flakeAnalysis: { gate: true, overallFlakeRate: 0, expiredQuarantines: [] },
  });
  assert.equal(blocked.decision, 'BLOCKED');
});
