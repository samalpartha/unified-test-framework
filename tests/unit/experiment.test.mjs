import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { assignVariant } from '../../demo/experiment.mjs';

test('experiment assignment stable, bounded, exact-boundary and balanced on synthetic sample', () => {
  const results = Array.from({ length: 1000 }, (_, i) => assignVariant('subject-' + i));
  let sawBucket49 = false;
  let sawBucket50 = false;
  for (let i = 0; i < results.length; i++) {
    const r = results[i];
    assert.deepEqual(r, assignVariant('subject-' + i));
    assert.equal(r.experiment, 'task-cta-v1');
    assert.ok(r.bucket >= 0 && r.bucket < 100);
    assert.equal(r.variant, r.bucket < 50 ? 'A' : 'B');
    if (r.bucket === 49) sawBucket49 = true;
    if (r.bucket === 50) sawBucket50 = true;
  }
  assert.equal(sawBucket49, true);
  assert.equal(sawBucket50, true);
  const expectedBucket0 = createHash('sha256').update('task-cta-v1:subject-0').digest().readUInt32BE(0) % 100;
  assert.equal(results[0].bucket, expectedBucket0);
  const a = results.filter((x) => x.variant === 'A').length;
  assert.ok(a >= 430 && a <= 570, 'deterministic assignment balance ' + a);
  assert.throws(() => assignVariant(''), /session required/);
  assert.throws(() => assignVariant(null), /session required/);
  assert.throws(() => assignVariant(['non-string-with-length']), /session required/);
});
