export interface FuzzCase {
  readonly id: string;
  readonly strategy: 'type-confusion' | 'boundary' | 'prototype-pollution' | 'deep-nesting' | 'encoding' | 'oversized';
  readonly payload: unknown;
  readonly expectRejected: boolean;
}

export interface ObjectSchema {
  readonly required?: readonly string[];
  readonly properties?: Record<string, { readonly type?: string; readonly maxLength?: number; readonly minLength?: number }>;
}

function lcg(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state;
  };
}

function buildDeepNestedObject(depth: number, leaf: unknown): Record<string, unknown> {
  let current: unknown = leaf;
  for (let i = 0; i < depth; i++) current = { nested: current };
  return current as Record<string, unknown>;
}

/**
 * Deterministically generates adversarial & boundary fuzz payloads directly from a JSON/OpenAPI object schema.
 * Replayable by seed; targets type confusion, length limits, deep nesting, prototype keys, and encoding anomalies.
 */
export function generateSchemaFuzzCases(schema: ObjectSchema, seed = 4242): readonly FuzzCase[] {
  if (!schema || typeof schema !== 'object' || !schema.properties || !Object.keys(schema.properties).length) {
    throw new Error('generateSchemaFuzzCases requires a schema with properties');
  }
  const next = lcg(seed);
  const token = String(next() % 10000).padStart(4, '0');
  const cases: FuzzCase[] = [];

  for (const [field, prop] of Object.entries(schema.properties)) {
    if (prop.type === 'string') {
      const max = prop.maxLength ?? 80;
      cases.push(
        { id: `${field}-type-number`, strategy: 'type-confusion', payload: { [field]: 12345 }, expectRejected: true },
        { id: `${field}-type-boolean`, strategy: 'type-confusion', payload: { [field]: true }, expectRejected: true },
        { id: `${field}-type-array`, strategy: 'type-confusion', payload: { [field]: ['a', 'b'] }, expectRejected: true },
        { id: `${field}-type-object`, strategy: 'type-confusion', payload: { [field]: { $gt: '' } }, expectRejected: true },
        { id: `${field}-empty`, strategy: 'boundary', payload: { [field]: '' }, expectRejected: true },
        { id: `${field}-over-max`, strategy: 'boundary', payload: { [field]: 'z'.repeat(max + 1) }, expectRejected: true },
        { id: `${field}-oversized-payload`, strategy: 'oversized', payload: { [field]: 'x'.repeat(9000) }, expectRejected: true },
        { id: `${field}-deep-nesting`, strategy: 'deep-nesting', payload: { [field]: buildDeepNestedObject(12, token) }, expectRejected: true },
        {
          id: `${field}-null-byte-encoding`,
          strategy: 'encoding',
          payload: { [field]: `fuzz-${token}\u0000-tail` },
          expectRejected: false,
        },
      );
    }
  }

  // Prototype-pollution / constructor extra-field injection
  const primaryField = schema.required?.[0] ?? Object.keys(schema.properties)[0];
  const protoPayload: Record<string, unknown> = { [primaryField]: `proto-${token}` };
  Object.defineProperty(protoPayload, '__proto__', { value: { admin: true }, enumerable: true });
  cases.push(
    { id: 'prototype-pollution-key', strategy: 'prototype-pollution', payload: protoPayload, expectRejected: true },
    {
      id: 'constructor-pollution-key',
      strategy: 'prototype-pollution',
      payload: { [primaryField]: `ctor-${token}`, constructor: { prototype: { isAdmin: true } } },
      expectRejected: true,
    },
  );

  return cases;
}
