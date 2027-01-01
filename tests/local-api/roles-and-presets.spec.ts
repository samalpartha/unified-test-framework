import { test, expect } from '../../src/fixtures/local';
import {
  expectedAuthorizationStatus,
  isAllowed,
  loadAllRoleManifests,
} from '../../src/data/roles';
import { createMalformedBodyPresets, createTitlePresets } from '../../src/data/presets';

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
