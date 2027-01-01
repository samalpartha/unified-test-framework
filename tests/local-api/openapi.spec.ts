import { test, expect } from '../../src/fixtures/local';
import { createOpenApiValidator, loadOpenApiSpec } from '../../src/api/openapi-validator';

const validator = createOpenApiValidator(loadOpenApiSpec());

test(
  'OpenAPI 3.1 contract validates live Task Lab happy-path lifecycle responses',
  { tag: ['@openapi', '@contract', '@regression'] },
  async ({ request, headers }, info) => {
    const checks: Array<{ op: string; valid: boolean; errors: string[] }> = [];
    const assertContract = async (method: string, path: string, response: Awaited<ReturnType<typeof request.get>>) => {
      const result = validator.validateResponse({
        method,
        path,
        status: response.status(),
        contentType: response.headers()['content-type'],
        body: await response.json(),
      });
      checks.push({ op: `${method} ${path} (${response.status()})`, valid: result.valid, errors: result.errors });
      expect(result.errors, `${method} ${path}: ${result.errors.join('; ')}`).toEqual([]);
      expect(result.valid).toBe(true);
    };

    await assertContract('GET', '/health', await request.get('/health'));
    await assertContract('GET', '/api/experiment', await request.get('/api/experiment', { headers }));
    await assertContract('GET', '/api/todos', await request.get('/api/todos', { headers }));

    const created = await request.post('/api/todos', { headers, data: { title: 'OpenAPI contract task' } });
    const body = (await created.json()) as { id: string };
    expect(
      validator.validateResponse({
        method: 'POST',
        path: '/api/todos',
        status: created.status(),
        contentType: created.headers()['content-type'],
        body,
      }).valid,
    ).toBe(true);

    await assertContract(
      'PATCH',
      `/api/todos/${body.id}`,
      await request.patch(`/api/todos/${body.id}`, { headers, data: { action: 'complete' } }),
    );
    await assertContract('DELETE', `/api/todos/${body.id}`, await request.delete(`/api/todos/${body.id}`, { headers }));

    await info.attach('openapi-contract-checks', {
      body: JSON.stringify({ specVersion: validator.specVersion, checks }, null, 2),
      contentType: 'application/json',
    });
  },
);

test(
  'OpenAPI 3.1 contract validates declared negative and error-path responses',
  { tag: ['@openapi', '@contract', '@negative', '@regression'] },
  async ({ request, headers }) => {
    const admin = await request.get('/api/admin');
    expect(
      validator.validateResponse({
        method: 'GET',
        path: '/api/admin',
        status: admin.status(),
        contentType: admin.headers()['content-type'],
        body: await admin.json(),
      }).valid,
    ).toBe(true);

    const badTitle = await request.post('/api/todos', { headers, data: { title: '' } });
    expect(
      validator.validateResponse({
        method: 'POST',
        path: '/api/todos',
        status: badTitle.status(),
        contentType: badTitle.headers()['content-type'],
        body: await badTitle.json(),
      }).valid,
    ).toBe(true);

    const missing = await request.delete('/api/todos/nonexistent-id', { headers });
    expect(
      validator.validateResponse({
        method: 'DELETE',
        path: '/api/todos/nonexistent-id',
        status: missing.status(),
        contentType: missing.headers()['content-type'],
        body: await missing.json(),
      }).valid,
    ).toBe(true);
  },
);
