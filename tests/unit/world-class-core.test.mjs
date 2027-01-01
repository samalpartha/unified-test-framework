import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import { createOpenApiValidator, loadOpenApiSpec } from '../../src/api/openapi-validator.ts';
import { analyzeFlakeHistory, validateQuarantineManifest } from '../../src/quality/flake-tracker.ts';
import { comparePngBuffers, decodePng } from '../../src/web/visual-diff.ts';
import { buildQualityScorecard, formatScorecardMarkdown } from '../../scripts/quality-scorecard.mjs';

function makePng(width, height, rgba) {
  const crcTable = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crcTable[i] = c >>> 0;
  }
  const crc32 = (buf) => {
    let c = 0xffffffff;
    for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const typeBuf = Buffer.from(type, 'ascii');
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
    return Buffer.concat([len, typeBuf, data, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bitDepth
  ihdr[9] = 6; // RGBA
  const stride = width * 4;
  const raw = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    for (let x = 0; x < width; x++) {
      const src = (y * width + x) * 4;
      const dst = y * (stride + 1) + 1 + x * 4;
      raw[dst] = rgba[src];
      raw[dst + 1] = rgba[src + 1];
      raw[dst + 2] = rgba[src + 2];
      raw[dst + 3] = rgba[src + 3];
    }
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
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

  const diff = comparePngBuffers(red, oneChanged, { maxDiffRatio: 0.1 });
  assert.equal(diff.passed, false);
  assert.equal(diff.mismatchedPixels, 1);
  assert.equal(diff.diffRatio, 0.25);

  const dim = comparePngBuffers(red, bigger);
  assert.equal(dim.passed, false);
  assert.equal(dim.dimensionMismatch, true);
  assert.throws(() => decodePng(Buffer.from('not-a-png')));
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
