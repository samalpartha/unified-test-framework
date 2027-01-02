import { test, expect } from '../../src/fixtures/local';
import { createOpenApiValidator, loadOpenApiSpec } from '../../src/api/openapi-validator';

test(
  'multi-armed A/B/C feature flag endpoint covers all variants deterministically and matches OpenAPI schema',
  { tag: ['@ab', '@openapi', '@regression'] },
  async ({ request }, info) => {
    const validator = createOpenApiValidator(loadOpenApiSpec());
    const counts: Record<string, number> = { A: 0, B: 0, C: 0 };

    for (let i = 0; i < 45; i++) {
      const sid = `flag-session-${i}`;
      const res = await request.get('/api/flags', { headers: { 'X-Test-Session': sid } });
      expect(res.status()).toBe(200);
      const body = await res.json();
      const validation = validator.validateResponse({
        method: 'GET',
        path: '/api/flags',
        status: res.status(),
        contentType: res.headers()['content-type'],
        body,
      });
      expect(validation.valid, validation.errors.join('; ')).toBe(true);
      expect(body.reason).toBe('rollout');
      expect(body.killSwitchActive).toBe(false);
      counts[body.variant] = (counts[body.variant] ?? 0) + 1;

      if (i === 0) {
        const repeat = await request.get('/api/flags', { headers: { 'X-Test-Session': sid } });
        expect(await repeat.json()).toEqual(body);
      }
    }

    await info.attach('flag-distribution', {
      body: JSON.stringify(counts, null, 2),
      contentType: 'application/json',
    });
    expect(counts.A).toBeGreaterThan(0);
    expect(counts.B).toBeGreaterThan(0);
    expect(counts.C).toBeGreaterThan(0);
  },
);

test(
  'feature flag kill-switch forces control fallback and rejects missing session or non-GET methods',
  { tag: ['@ab', '@openapi', '@regression'] },
  async ({ request }) => {
    const validator = createOpenApiValidator(loadOpenApiSpec());

    for (let i = 0; i < 10; i++) {
      const res = await request.get('/api/flags?killSwitch=1', {
        headers: { 'X-Test-Session': `ks-session-${i}` },
      });
      expect(res.status()).toBe(200);
      const body = await res.json();
      const validation = validator.validateResponse({
        method: 'GET',
        path: '/api/flags?killSwitch=1',
        status: res.status(),
        contentType: res.headers()['content-type'],
        body,
      });
      expect(validation.valid, validation.errors.join('; ')).toBe(true);
      expect(body.variant).toBe('A');
      expect(body.reason).toBe('kill-switch');
      expect(body.bucket).toBeNull();
      expect(body.killSwitchActive).toBe(true);
    }

    const noSession = await request.get('/api/flags');
    expect(noSession.status()).toBe(400);
    expect(
      validator.validateResponse({
        method: 'GET',
        path: '/api/flags',
        status: 400,
        contentType: noSession.headers()['content-type'],
        body: await noSession.json(),
      }).valid,
    ).toBe(true);

    const postRes = await request.post('/api/flags', {
      headers: { 'X-Test-Session': 'ks-post' },
    });
    expect(postRes.status()).toBe(405);
  },
);
