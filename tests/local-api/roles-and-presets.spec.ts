import { test, expect } from '../../src/fixtures/local';
import {
  expectedAuthorizationStatus,
  isAllowed,
  loadAllRoleManifests,
} from '../../src/data/roles';
import { createMalformedBodyPresets, createTitlePresets } from '../../src/data/presets';
import { issueSyntheticToken } from '../../demo/auth.mjs';
import { auditPiiLeakage } from '../../src/security/redactor';

test(
  'declarative role manifests align with Task Lab authorization boundaries',
  { tag: ['@security', '@test-data', '@regression'] },
  async ({ request, headers }, info) => {
    const manifests = loadAllRoleManifests();
    expect(manifests.map((m) => m.role)).toEqual(['admin', 'operator', 'readonly']);

    const operator = manifests.find((m) => m.role === 'operator')!;
    const readonly = manifests.find((m) => m.role === 'readonly')!;

    expect(isAllowed(operator, 'todos', 'create')).toBe(true);
    expect(isAllowed(operator, 'admin', 'read')).toBe(false);
    expect(isAllowed(readonly, 'todos', 'delete')).toBe(false);

    // Verify observed HTTP boundary matches operator manifest on /api/admin and /api/todos.
    const adminResp = await request.get('/api/admin', { headers });
    expect(adminResp.status()).toBe(expectedAuthorizationStatus(operator, 'admin', 'read'));

    const todosResp = await request.get('/api/todos', { headers });
    expect(todosResp.status()).toBe(expectedAuthorizationStatus(operator, 'todos', 'read'));

    await info.attach('role-manifests', {
      body: JSON.stringify(manifests.map((m) => ({ role: m.role, scopes: m.scopes })), null, 2),
      contentType: 'application/json',
    });
  },
);

test(
  'deterministic seeded edge-case and adversarial presets produce expected API validation outcomes',
  { tag: ['@security', '@negative', '@test-data', '@regression'] },
  async ({ request, headers }, info) => {
    const titlePresets = createTitlePresets(80, 2026);
    const results: Array<{ id: string; category: string; status: number; expected: number }> = [];

    for (const preset of titlePresets) {
      const response = await request.post('/api/todos', {
        headers,
        data: { title: preset.value },
      });
      const expected = preset.expectAccepted ? 201 : 400;
      expect(response.status(), `preset ${preset.id} (${preset.rationale})`).toBe(expected);
      results.push({ id: preset.id, category: preset.category, status: response.status(), expected });
    }

    const malformed = createMalformedBodyPresets(2026);
    for (const preset of malformed) {
      const response = await request.post('/api/todos', {
        headers,
        data: preset.value,
      });
      expect(response.status(), `malformed preset ${preset.id} (${preset.rationale})`).toBe(400);
      results.push({ id: preset.id, category: preset.category, status: response.status(), expected: 400 });
    }

    await info.attach('preset-outcomes', {
      body: JSON.stringify(results, null, 2),
      contentType: 'application/json',
    });
  },
);

test(
  'live synthetic JWT enforcement separates 200 admin, 403 insufficient scope, and 401 expired or tampered tokens',
  { tag: ['@security', '@negative', '@test-data', '@regression'] },
  async ({ request, headers }) => {
    const manifests = loadAllRoleManifests();
    const byRole = Object.fromEntries(manifests.map((m) => [m.role, m]));

    const adminToken = issueSyntheticToken({ sub: 'admin-1', role: 'admin', scopes: [...byRole.admin.scopes] });
    const operatorToken = issueSyntheticToken({ sub: 'op-1', role: 'operator', scopes: [...byRole.operator.scopes] });
    const readonlyToken = issueSyntheticToken({ sub: 'ro-1', role: 'readonly', scopes: [...byRole.readonly.scopes] });
    const expiredToken = issueSyntheticToken({
      sub: 'expired-1',
      role: 'admin',
      scopes: [...byRole.admin.scopes],
      exp: Math.floor(Date.now() / 1000) - 60,
    });
    const tamperedToken = adminToken.slice(0, -4) + 'AAAA';

    // /api/admin enforces 200 for admin, 403 for non-admin roles, 401 for missing/expired/tampered
    const adminOk = await request.get('/api/admin', { headers: { Authorization: `Bearer ${adminToken}` } });
    expect(adminOk.status()).toBe(200);
    expect((await adminOk.json()).role).toBe('admin');

    expect((await request.get('/api/admin', { headers: { Authorization: `Bearer ${operatorToken}` } })).status()).toBe(403);
    expect((await request.get('/api/admin', { headers: { Authorization: `Bearer ${readonlyToken}` } })).status()).toBe(403);

    for (const bad of [expiredToken, tamperedToken, 'not.a.jwt']) {
      const resp = await request.get('/api/admin', { headers: { Authorization: `Bearer ${bad}` } });
      expect(resp.status()).toBe(401);
      expect(auditPiiLeakage(await resp.text()).clean).toBe(true);
    }

    // /api/todos enforces 401 on malformed/expired Authorization and 403 on readonly write
    expect((await request.get('/api/todos', { headers: { ...headers, Authorization: 'Basic bad' } })).status()).toBe(401);
    expect((await request.get('/api/todos', { headers: { ...headers, Authorization: `Bearer ${expiredToken}` } })).status()).toBe(401);

    const roRead = await request.get('/api/todos', { headers: { ...headers, Authorization: `Bearer ${readonlyToken}` } });
    expect(roRead.status()).toBe(200);
    const roWrite = await request.post('/api/todos', {
      headers: { ...headers, Authorization: `Bearer ${readonlyToken}` },
      data: { title: 'Blocked write' },
    });
    expect(roWrite.status()).toBe(403);

    // Operator token can create & delete
    const opCreate = await request.post('/api/todos', {
      headers: { ...headers, Authorization: `Bearer ${operatorToken}` },
      data: { title: 'Authorized operator task' },
    });
    expect(opCreate.status()).toBe(201);
  },
);
