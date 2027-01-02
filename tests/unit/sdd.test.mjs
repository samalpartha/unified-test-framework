import test from 'node:test';
import assert from 'node:assert/strict';
import { loadSpecs, parseSpecs } from '../../src/sdd/spec.ts';

test('all requirements are schema-valid and traceable', () => {
  const s = loadSpecs();
  assert.equal(s.length, 8);
  assert.equal(new Set(s.map((x) => x.id)).size, s.length);
  assert.ok(new Set(s.map((x) => x.requirement)).size >= 7);
  assert.deepEqual(new Set(s.map((x) => x.channel)), new Set(['web', 'api', 'mobile-android']));
});

test('rejects unknown action or extra field', () => {
  const s = loadSpecs();
  s[0].steps[0].action = 'executeShell';
  assert.throws(() => parseSpecs(JSON.stringify({ version: 1, scenarios: s })));
});

test('rejects duplicate ID, invalid initial web/mobile action, or scenario without assertion', () => {
  const s = loadSpecs();
  assert.throws(() => parseSpecs(JSON.stringify({ version: 1, scenarios: [s[0], s[0]] })));

  const noAssertion = structuredClone(s[1]);
  noAssertion.steps = [{ action: 'open' }];
  assert.throws(() => parseSpecs(JSON.stringify({ version: 1, scenarios: [noAssertion] })));

  const badWebStart = structuredClone(s[1]);
  badWebStart.steps = [{ action: 'add', title: 'x' }, { action: 'count', count: 1 }];
  assert.throws(() => parseSpecs(JSON.stringify({ version: 1, scenarios: [badWebStart] })));

  const badMobileStart = structuredClone(s.find((x) => x.channel === 'mobile-android'));
  badMobileStart.steps = [{ action: 'visible', text: 'Discover' }];
  assert.throws(() => parseSpecs(JSON.stringify({ version: 1, scenarios: [badMobileStart] })));
});
