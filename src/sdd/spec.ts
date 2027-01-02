import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import Ajv from 'ajv';

export type Channel = 'api' | 'web' | 'mobile-android';
export type Step = {
  action: string;
  title?: string;
  transition?: string;
  status?: number;
  count?: number;
  text?: string;
  seed?: number;
  serviceDate?: string;
  eligible?: boolean;
  amountCents?: number;
  claimStatus?: string;
  path?: string;
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  role?: string;
  resource?: string;
  roleAction?: 'read' | 'create' | 'update' | 'delete';
  maxTtfbMs?: number;
  maxTransferBytes?: number;
};
export type Scenario = { id: string; requirement: string; channel: Channel; title: string; tags: string[]; steps: Step[] };

const step = (action: string, fields: Record<string, unknown> = {}) => ({
  type: 'object',
  additionalProperties: false,
  required: ['action', ...Object.keys(fields)],
  properties: { action: { const: action }, ...fields },
});

const str = { type: 'string', minLength: 1 };
const status = { type: 'integer', minimum: 100, maximum: 599 };
const count = { type: 'integer', minimum: 0 };
const positiveInt = { type: 'integer', minimum: 1 };

const variants: Record<Channel, unknown[]> = {
  api: [
    step('create', { title: str, status }),
    step('transition', { transition: { enum: ['complete', 'reopen'] }, status }),
    step('list', { count }),
    step('state', { text: { enum: ['active', 'completed'] } }),
    step('delete', { status }),
    step('mockFixture', { seed: { type: 'integer', minimum: 0, maximum: 4294967295 } }),
    step('mockEligibility', { serviceDate: { type: 'string', pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' }, eligible: { type: 'boolean' } }),
    step('mockClaim', { serviceDate: { type: 'string', pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' }, amountCents: { type: 'integer', minimum: 1, maximum: 10000000 }, status }),
    step('mockClaimTransition', { claimStatus: { enum: ['in-review', 'completed'] }, status }),
    step('checkHeaders', { path: str }),
    step('checkOpenApi', { method: { enum: ['GET', 'POST', 'PATCH', 'DELETE'] }, path: str, status }),
    step('checkRoleDenied', { role: str, resource: str, roleAction: { enum: ['read', 'create', 'update', 'delete'] }, path: str }),
  ],
  web: [
    step('hybridGate', { path: str, status }),
    step('open'),
    step('add', { title: str }),
    step('complete', { title: str }),
    step('reopen', { title: str }),
    step('delete', { title: str }),
    step('visible', { text: str }),
    step('count', { count }),
    step('checkA11y'),
    step('assertCwv', { maxTtfbMs: positiveInt, maxTransferBytes: positiveInt }),
  ],
  'mobile-android': [step('launch'), step('visible', { text: str })],
};

const ALLOWED_TAGS = [
  '@smoke', '@bvt', '@regression', '@accessibility', '@security', '@contract',
  '@state', '@uat', '@healthcare', '@integration', '@test-data',
  '@hybrid', '@cwv', '@hygiene', '@openapi', '@resilience', '@performance', '@negative',
];

const schema = {
  type: 'object',
  required: ['version', 'scenarios'],
  additionalProperties: false,
  properties: {
    version: { const: 1 },
    scenarios: {
      type: 'array',
      minItems: 1,
      items: {
        oneOf: Object.entries(variants).map(([channel, steps]) => ({
          type: 'object',
          additionalProperties: false,
          required: ['id', 'requirement', 'channel', 'title', 'tags', 'steps'],
          properties: {
            id: { type: 'string', pattern: '^SDD-[A-Z]+-[0-9]+$' },
            requirement: { type: 'string', pattern: '^REQ-[A-Z]+-[0-9]+$' },
            channel: { const: channel },
            title: str,
            tags: { type: 'array', minItems: 1, uniqueItems: true, items: { enum: ALLOWED_TAGS } },
            steps: { type: 'array', minItems: 1, items: { oneOf: steps } },
          },
        })),
      },
    },
  },
};

const OBSERVABLE_ASSERTIONS = new Set([
  'visible', 'list', 'state', 'count', 'mockEligibility', 'mockClaim', 'mockClaimTransition',
  'checkHeaders', 'checkOpenApi', 'checkRoleDenied', 'checkA11y', 'assertCwv',
]);

const validate = new Ajv({ allErrors: true }).compile(schema);

export function parseSpecs(source: string): Scenario[] {
  const doc: unknown = parse(source, { uniqueKeys: true });
  if (!validate(doc)) throw new Error('Invalid specification: ' + JSON.stringify(validate.errors));
  const scenarios = (doc as { scenarios: Scenario[] }).scenarios;
  if (new Set(scenarios.map((s) => s.id)).size !== scenarios.length) throw new Error('Duplicate scenario id');
  for (const s of scenarios) {
    if (s.channel === 'web' && s.steps[0].action !== 'open' && s.steps[0].action !== 'hybridGate') {
      throw new Error(s.id + ' must open or hybridGate first');
    }
    if (s.channel === 'mobile-android' && s.steps[0].action !== 'launch') {
      throw new Error(s.id + ' must launch first');
    }
    if (!s.steps.some((x) => OBSERVABLE_ASSERTIONS.has(x.action))) {
      throw new Error(s.id + ' lacks an observable assertion');
    }
  }
  return scenarios;
}

export function loadSpecs(channel?: Channel): Scenario[] {
  return parseSpecs(readFileSync(new URL('../../specs/task-lab.yaml', import.meta.url), 'utf8')).filter(
    (s) => !channel || s.channel === channel,
  );
}
