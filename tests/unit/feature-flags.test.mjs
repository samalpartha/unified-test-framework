import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateFlagSpec,
  evaluateFeatureFlag,
  verifyExposureParity,
} from '../../src/quality/feature-flags.ts';
import { DEFAULT_FLAG_SPEC, evaluateFeatureFlag as evaluateRuntimeFlag } from '../../demo/flags.mjs';

const SPEC = {
  key: 'task-layout-v2',
  controlVariant: 'A',
  variants: [
    { name: 'A', weight: 50 },
    { name: 'B', weight: 30 },
    { name: 'C', weight: 20 },
  ],
  killSwitch: false,
  overrides: { 'qa-force-c': 'C' },
};

test('feature flag validation fails closed on invalid specifications', () => {
  assert.doesNotThrow(() => validateFlagSpec(SPEC));
  assert.throws(() => validateFlagSpec(null));
  assert.throws(() => validateFlagSpec({ ...SPEC, key: '   ' }));
  assert.throws(() => validateFlagSpec({ ...SPEC, variants: [{ name: 'A', weight: 100 }] }));
  assert.throws(() => validateFlagSpec({ ...SPEC, variants: [{ name: 'A', weight: 50 }, { name: 'A', weight: 50 }] }));
  assert.throws(() => validateFlagSpec({ ...SPEC, variants: [{ name: 'A', weight: 50 }, { name: 'B', weight: 40 }] }));
  assert.throws(() => validateFlagSpec({ ...SPEC, variants: [{ name: 'A', weight: -10 }, { name: 'B', weight: 110 }] }));
  assert.throws(() => validateFlagSpec({ ...SPEC, controlVariant: 'Z' }));
  assert.throws(() => validateFlagSpec({ ...SPEC, overrides: { u1: 'UNKNOWN' } }));
  assert.throws(() => validateFlagSpec({ ...SPEC, overrides: [] }));
  assert.throws(() => evaluateFeatureFlag(SPEC, ''));
});

test('multi-armed A/B/C flag honors overrides, kill-switch, and 50/30/20 rollout parity', () => {
  const override = evaluateFeatureFlag(SPEC, 'qa-force-c');
  assert.deepEqual(override, {
    flag: 'task-layout-v2',
    variant: 'C',
    reason: 'override',
    bucket: null,
    killSwitchActive: false,
  });

  const killed = evaluateFeatureFlag({ ...SPEC, killSwitch: true }, 'qa-force-c');
  assert.deepEqual(killed, {
    flag: 'task-layout-v2',
    variant: 'A',
    reason: 'kill-switch',
    bucket: null,
    killSwitchActive: true,
  });

  const evaluations = Array.from({ length: 1000 }, (_, i) => evaluateFeatureFlag(SPEC, `subject-${i}`));
  assert.deepEqual(evaluations[0], evaluateFeatureFlag(SPEC, 'subject-0'));
  assert.deepEqual(evaluateRuntimeFlag(DEFAULT_FLAG_SPEC, 'subject-0'), evaluations[0]);

  const parity = verifyExposureParity(evaluations, SPEC, 5);
  assert.equal(parity.ok, true);
  assert.equal(parity.totalRollout, 1000);
  assert.ok(parity.counts.A > 0 && parity.counts.B > 0 && parity.counts.C > 0);
});

test('exposure parity catches SRM, wrong flag, unknown variant, and empty rollout', () => {
  assert.equal(verifyExposureParity([], SPEC).ok, false);
  assert.throws(() => verifyExposureParity([], SPEC, -1));

  const skewed = [
    { flag: 'task-layout-v2', variant: 'A', reason: 'rollout', bucket: 1, killSwitchActive: false },
    { flag: 'other-flag', variant: 'A', reason: 'rollout', bucket: 2, killSwitchActive: false },
    { flag: 'task-layout-v2', variant: 'UNKNOWN', reason: 'rollout', bucket: 3, killSwitchActive: false },
  ];
  const report = verifyExposureParity(skewed, SPEC, 2);
  assert.equal(report.ok, false);
  assert.ok(report.errors.length >= 3);
});
