// Deliberately restricted to owned loopback target; never direct load at public demos.
import http from 'k6/http';
import { check, sleep } from 'k6';

const base = __ENV.K6_BASE_URL || 'http://127.0.0.1:4173';
if (!/^http:\/\/127\.0\.0\.1:[0-9]{1,5}$/.test(base)) {
  throw new Error('K6_BASE_URL must be an owned IPv4 loopback HTTP endpoint');
}

const profile = __ENV.K6_PROFILE || 'smoke';
const workload = __ENV.K6_WORKLOAD || 'mixed';

const profiles = {
  smoke: { executor: 'constant-vus', vus: 1, duration: '5s' },
  load: { executor: 'ramping-vus', startVUs: 1, stages: [{ duration: '5s', target: 5 }, { duration: '10s', target: 5 }, { duration: '5s', target: 0 }] },
  spike: { executor: 'ramping-vus', startVUs: 1, stages: [{ duration: '2s', target: 10 }, { duration: '5s', target: 10 }, { duration: '3s', target: 0 }] },
  stress: { executor: 'ramping-vus', startVUs: 1, stages: [{ duration: '5s', target: 10 }, { duration: '10s', target: 20 }, { duration: '5s', target: 0 }] },
  soak: { executor: 'constant-vus', vus: 3, duration: '60s' },
};
if (!Object.prototype.hasOwnProperty.call(profiles, profile)) throw new Error('Unknown k6 profile');
if (!['read', 'mixed', 'healthcare'].includes(workload)) throw new Error('Unknown K6_WORKLOAD (expected read | mixed | healthcare)');

export const options = {
  scenarios: { [profile]: profiles[profile] },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<500', 'p(99)<1000'],
    checks: ['rate>0.99'],
    http_reqs: ['count>0'],
  },
  discardResponseBodies: false,
};

function runRead(headers) {
  const r = http.get(base + '/health', { redirects: 0, tags: { endpoint: 'health' } });
  check(r, { 'health status is 200': (v) => v.status === 200, 'health response is ok': (v) => { try { return v.json('status') === 'ok'; } catch (_) { return false; } } });
  const api = http.get(base + '/api/todos', { headers, redirects: 0, tags: { endpoint: 'todos-list' } });
  check(api, { 'list status is 200': (v) => v.status === 200, 'list is array': (v) => { try { return Array.isArray(v.json()); } catch (_) { return false; } } });
}

function runMixedCrud(headers) {
  runRead(headers);
  const created = http.post(base + '/api/todos', JSON.stringify({ title: `k6-task-${__VU}-${__ITER}` }), { headers, redirects: 0, tags: { endpoint: 'todos-create' } });
  const okCreate = check(created, { 'create status is 201': (v) => v.status === 201 });
  if (!okCreate) return;
  const id = created.json('id');
  const patched = http.patch(base + '/api/todos/' + id, JSON.stringify({ action: 'complete' }), { headers, redirects: 0, tags: { endpoint: 'todos-complete' } });
  check(patched, { 'complete status is 200': (v) => v.status === 200, 'status is completed': (v) => { try { return v.json('status') === 'completed'; } catch (_) { return false; } } });
  const deleted = http.del(base + '/api/todos/' + id, null, { headers, redirects: 0, tags: { endpoint: 'todos-delete' } });
  check(deleted, { 'delete status is 200': (v) => v.status === 200 });
}

function runHealthcare(headers) {
  const fixture = http.post(base + '/api/mock/v1/fixtures', JSON.stringify({ seed: 1000 + __VU }), { headers, redirects: 0, tags: { endpoint: 'hc-fixture' } });
  if (!check(fixture, { 'fixture created 201': (v) => v.status === 201 })) return;
  const memberId = fixture.json('members.0.id');
  const providerId = fixture.json('providers.0.id');
  const elig = http.get(
    `${base}/api/mock/v1/eligibility?memberId=${encodeURIComponent(memberId)}&providerId=${encodeURIComponent(providerId)}&serviceDate=2027-01-01`,
    { headers, redirects: 0, tags: { endpoint: 'hc-eligibility' } },
  );
  check(elig, { 'eligibility 200': (v) => v.status === 200, 'eligible true': (v) => { try { return v.json('eligible') === true; } catch (_) { return false; } } });
  const claim = http.post(
    base + '/api/mock/v1/claims',
    JSON.stringify({ memberId, providerId, serviceDate: '2027-01-01', amountCents: 12500, idempotencyKey: `k6-${__VU}-${__ITER}` }),
    { headers, redirects: 0, tags: { endpoint: 'hc-claim' } },
  );
  check(claim, { 'claim created 201': (v) => v.status === 201 });
}

export default function () {
  const headers = { 'Content-Type': 'application/json', 'X-Test-Session': `k6-vu-${__VU}` };
  if (workload === 'read') runRead(headers);
  else if (workload === 'healthcare') runHealthcare(headers);
  else runMixedCrud(headers);
  sleep(0.2);
}

export function handleSummary(data) {
  return {
    'artifacts/k6-summary.json': JSON.stringify(data, null, 2),
    stdout: JSON.stringify({ workload, profile, metrics: data.metrics }, null, 2) + '\n',
  };
}
