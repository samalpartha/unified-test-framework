import test from 'node:test';
import assert from 'node:assert/strict';
import { createLocatorRegistry, splitTopLevelSelector } from '../../src/web/locator-registry.ts';
import { rankProximityCandidates, resolveAdvisorMode } from '../../src/web/locator-advisor.ts';
import {
  expectedAuthorizationStatus,
  isAllowed,
  loadAllRoleManifests,
  loadRoleManifest,
  validateRoleManifest,
} from '../../src/data/roles.ts';
import { createMalformedBodyPresets, createTitlePresets } from '../../src/data/presets.ts';

test('splitTopLevelSelector splits selector lists without breaking nested quotes or brackets', () => {
  assert.deepEqual(
    splitTopLevelSelector('button[data-label="a, b"], :is(a, span), #submit'),
    ['button[data-label="a, b"]', ':is(a, span)', '#submit'],
  );
  assert.deepEqual(splitTopLevelSelector(''), []);
});

test('LocatorRegistry registers unique alternatives and rejects malformed input', () => {
  const reg = createLocatorRegistry({});
  reg.register('button.old', [{ selector: 'button.new', reason: 'redesign' }]);
  reg.register('button.old', [
    { selector: 'button.new', reason: 'duplicate ignored' },
    { selector: '[data-testid="cta"]', reason: 'testid' },
  ]);
  assert.equal(reg.lookup('button.old').length, 2);
  assert.equal(reg.entries()['button.old'].length, 2);
  assert.deepEqual(reg.lookup('missing'), []);
  assert.throws(() => reg.register('', [{ selector: '#x', reason: 'bad' }]));
  assert.throws(() => reg.register('#x', []));
  assert.deepEqual(splitTopLevelSelector('a[title="x\\"y,z"], b'), ['a[title="x\\"y,z"]', 'b']);
});

test('resolveAdvisorMode forces fail-closed diagnose mode in CI', () => {
  assert.equal(resolveAdvisorMode('heal-warn', true), 'diagnose');
  assert.equal(resolveAdvisorMode('diagnose', true), 'diagnose');
  assert.equal(resolveAdvisorMode('heal-warn', false), 'heal-warn');
  assert.equal(resolveAdvisorMode(undefined, false), 'diagnose');
  assert.equal(resolveAdvisorMode('unknown', false), 'diagnose');
});

test('rankProximityCandidates ranks matching semantic signals deterministically', () => {
  const candidates = [
    { tag: 'button', id: '', name: '', role: '', ariaLabel: '', testId: '', text: 'Cancel', selector: 'button.cancel' },
    { tag: 'button', id: 'save', name: '', role: 'button', ariaLabel: 'Add task', testId: 'add-btn', text: 'Add task', selector: '[data-testid="add-btn"]' },
  ];
  const ranked = rankProximityCandidates(candidates, { role: 'button', text: 'Add task', testId: 'add-btn' });
  assert.equal(ranked[0].candidate.selector, '[data-testid="add-btn"]');
  assert.ok(ranked[0].score > ranked[1].score);
});

test('role manifests load, validate strictly and enforce fail-closed authorization oracle', () => {
  const manifests = loadAllRoleManifests();
  assert.deepEqual(manifests.map((m) => m.role), ['admin', 'operator', 'readonly']);

  const admin = manifests.find((m) => m.role === 'admin');
  const readonly = manifests.find((m) => m.role === 'readonly');
  assert.equal(isAllowed(admin, 'admin', 'read'), true);
  assert.equal(isAllowed(readonly, 'admin', 'read'), false);
  assert.equal(isAllowed(readonly, 'unknown-resource', 'read'), false);
  assert.equal(expectedAuthorizationStatus(readonly, 'todos', 'read'), 200);
  assert.equal(expectedAuthorizationStatus(readonly, 'todos', 'delete'), 403);

  assert.throws(() => validateRoleManifest(null));
  assert.throws(() => validateRoleManifest({ version: 2, role: 'x' }));
  assert.throws(() => validateRoleManifest({ version: 1, role: 'Bad Role' }));
  assert.throws(() => validateRoleManifest({ version: 1, role: 'okrole', description: '' }));
  assert.throws(() => validateRoleManifest({ version: 1, role: 'okrole', description: 'd', scopes: [] }));
  assert.throws(() => validateRoleManifest({ version: 1, role: 'okrole', description: 'd', scopes: ['a'], permissions: null }));
  assert.throws(() => validateRoleManifest({ version: 1, role: 'okrole', description: 'd', scopes: ['a'], permissions: {}, forbiddenResources: 'bad' }));
  assert.throws(() => validateRoleManifest({ version: 1, role: 'okrole', description: 'd', scopes: ['a'], permissions: {}, forbiddenResources: [], expectedHttpStatus: { allowed: 500, denied: 200 } }));
  assert.throws(() => loadRoleManifest('../escape'));
  assert.throws(() =>
    validateRoleManifest({
      version: 1,
      role: 'conflict',
      description: 'bad',
      scopes: ['a:b'],
      permissions: { admin: ['read'] },
      forbiddenResources: ['admin'],
      expectedHttpStatus: { allowed: 200, denied: 403 },
    }),
  );
  assert.throws(() =>
    validateRoleManifest({
      version: 1,
      role: 'badaction',
      description: 'bad',
      scopes: ['a:b'],
      permissions: { todos: ['execute'] },
      forbiddenResources: [],
      expectedHttpStatus: { allowed: 200, denied: 403 },
    }),
  );
});

test('deterministic presets are repeatable by seed and cover negative, boundary, edge and security categories', () => {
  const a = createTitlePresets(80, 99);
  const b = createTitlePresets(80, 99);
  const c = createTitlePresets(80, 100);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
  const categories = new Set(a.map((p) => p.category));
  assert.deepEqual([...categories].sort(), ['boundary', 'edge', 'negative', 'security']);
  assert.throws(() => createTitlePresets(0, 1));

  const malformed = createMalformedBodyPresets(99);
  assert.equal(malformed.length, 4);
  assert.ok(malformed.every((p) => p.expectAccepted === false));
});
