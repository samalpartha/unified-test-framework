import { test, expect } from '../../src/fixtures/local';
import { loadOpenApiSpec } from '../../src/api/openapi-validator';
import { generateSchemaFuzzCases } from '../../src/api/schema-fuzzer';
import { auditPiiLeakage } from '../../src/security/redactor';

test(
  'OpenAPI schema-driven fuzzer triggers zero 5xx errors and enforces validation boundaries',
  { tag: ['@fuzz', '@security', '@negative', '@regression'] },
  async ({ request, headers }, info) => {
    const spec = loadOpenApiSpec();
    const taskSchema = spec.components?.schemas?.Task as {
      required?: string[];
      properties?: Record<string, { type?: string; maxLength?: number }>;
    };
    const cases = generateSchemaFuzzCases(
      { required: ['title'], properties: { title: taskSchema.properties!.title } },
      4242,
    );

    const observations: Array<{ id: string; strategy: string; status: number }> = [];
    for (const c of cases) {
      const response = await request.post('/api/todos', {
        headers,
        data: c.payload,
      });
      const status = response.status();
      const bodyText = await response.text();
      observations.push({ id: c.id, strategy: c.strategy, status });

      expect(status, `fuzz case ${c.id} caused server error`).toBeLessThan(500);
      if (c.expectRejected) {
        expect([400, 413], `fuzz case ${c.id} expected 400/413, got ${status}`).toContain(status);
      } else {
        expect([201, 400], `fuzz case ${c.id} unexpected status ${status}`).toContain(status);
      }
      expect(auditPiiLeakage(bodyText).clean, `PII leakage in error response for ${c.id}`).toBe(true);
    }

    await info.attach('schema-fuzz-results', {
      body: JSON.stringify({ seed: 4242, count: observations.length, observations }, null, 2),
      contentType: 'application/json',
    });
  },
);

test(
  'CORS preflight and cross-origin requests do not receive permissive wildcard headers',
  { tag: ['@fuzz', '@security', '@negative', '@regression'] },
  async ({ request, headers }) => {
    const preflight = await request.fetch('/api/todos', {
      method: 'OPTIONS',
      headers: {
        ...headers,
        Origin: 'https://untrusted.example',
        'Access-Control-Request-Method': 'POST',
      },
    });
    expect(preflight.status()).toBe(405);
    expect(preflight.headers()['access-control-allow-origin']).toBeUndefined();

    const crossOriginGet = await request.get('/api/todos', {
      headers: { ...headers, Origin: 'https://untrusted.example' },
    });
    expect(crossOriginGet.headers()['access-control-allow-origin']).toBeUndefined();
    expect(crossOriginGet.headers()['cross-origin-resource-policy']).toBe('same-origin');
  },
);
