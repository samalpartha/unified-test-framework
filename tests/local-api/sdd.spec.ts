import { test, expect } from '../../src/fixtures/local';
import { loadSpecs } from '../../src/sdd/spec';
import { evaluateHeaderHygiene } from '../../src/api/http-hygiene';
import { createOpenApiValidator, loadOpenApiSpec } from '../../src/api/openapi-validator';
import { expectedAuthorizationStatus, loadRoleManifest } from '../../src/data/roles';

const openApiValidator = createOpenApiValidator(loadOpenApiSpec());

for (const scenario of loadSpecs('api')) {
  test(
    scenario.id + ' ' + scenario.title,
    { tag: scenario.tags, annotation: { type: 'requirement', description: scenario.requirement } },
    async ({ request, headers }, info) => {
      await info.attach('specification', { body: JSON.stringify(scenario, null, 2), contentType: 'application/json' });
      let id: string | undefined;
      let mock: { members: { id: string }[]; providers: { id: string }[] } | undefined;
      let claimId: string | undefined;

      for (const step of scenario.steps) {
        await test.step(step.action, async () => {
          switch (step.action) {
            case 'create': {
              const r = await request.post('/api/todos', { headers, data: { title: step.title } });
              expect(r.status()).toBe(step.status);
              id = (await r.json()).id;
              break;
            }
            case 'transition': {
              expect(id).toBeTruthy();
              const r = await request.patch('/api/todos/' + id, { headers, data: { action: step.transition } });
              expect(r.status()).toBe(step.status);
              break;
            }
            case 'state': {
              const r = await request.get('/api/todos', { headers });
              expect(r.status()).toBe(200);
              expect((await r.json()).find((t: { id: string }) => t.id === id)?.status).toBe(step.text);
              break;
            }
            case 'delete': {
              const r = await request.delete('/api/todos/' + id, { headers });
              expect(r.status()).toBe(step.status);
              break;
            }
            case 'list': {
              const r = await request.get('/api/todos', { headers });
              expect(r.status()).toBe(200);
              expect(await r.json()).toHaveLength(step.count!);
              break;
            }
            case 'mockFixture': {
              const r = await request.post('/api/mock/v1/fixtures', { headers, data: { seed: step.seed } });
              expect(r.status()).toBe(201);
              mock = await r.json();
              break;
            }
            case 'mockEligibility': {
              expect(mock).toBeDefined();
              const r = await request.get(
                '/api/mock/v1/eligibility?' +
                  new URLSearchParams({
                    memberId: mock!.members[0].id,
                    providerId: mock!.providers[0].id,
                    serviceDate: step.serviceDate!,
                  }),
                { headers },
              );
              expect(r.status()).toBe(200);
              expect((await r.json()).eligible).toBe(step.eligible);
              break;
            }
            case 'mockClaim': {
              expect(mock).toBeDefined();
              const r = await request.post('/api/mock/v1/claims', {
                headers,
                data: {
                  memberId: mock!.members[0].id,
                  providerId: mock!.providers[0].id,
                  serviceDate: step.serviceDate,
                  amountCents: step.amountCents,
                  idempotencyKey: 'sdd-claim',
                },
              });
              expect(r.status()).toBe(step.status);
              claimId = (await r.json()).id;
              break;
            }
            case 'mockClaimTransition': {
              expect(claimId).toBeTruthy();
              const r = await request.patch('/api/mock/v1/claims/' + claimId, { headers, data: { status: step.claimStatus } });
              expect(r.status()).toBe(step.status);
              if (step.status === 200) expect((await r.json()).status).toBe(step.claimStatus);
              break;
            }
            case 'checkHeaders': {
              const r = await request.get(step.path!, { headers });
              const hygiene = evaluateHeaderHygiene(r.headers(), {
                required: { 'x-content-type-options': 'nosniff', 'cache-control': 'no-store' },
              });
              expect(hygiene.passed, JSON.stringify(hygiene)).toBe(true);
              break;
            }
            case 'checkOpenApi': {
              const r = await request.get(step.path!, { headers });
              expect(r.status()).toBe(step.status);
              const validation = openApiValidator.validateResponse({
                method: step.method!,
                path: step.path!,
                status: r.status(),
                contentType: r.headers()['content-type'],
                body: await r.json(),
              });
              expect(validation.errors, validation.errors.join('; ')).toEqual([]);
              expect(validation.valid).toBe(true);
              break;
            }
            case 'checkRoleDenied': {
              const manifest = loadRoleManifest(step.role!);
              const expectedStatus = expectedAuthorizationStatus(manifest, step.resource!, step.roleAction!);
              const r = await request.get(step.path!, { headers });
              expect(r.status()).toBe(expectedStatus);
              break;
            }
            default:
              throw Error('Unsupported action ' + step.action);
          }
        });
      }
    },
  );
}
