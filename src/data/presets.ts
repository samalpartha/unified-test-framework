export type PresetCategory = 'negative' | 'boundary' | 'edge' | 'security';

export interface PayloadPreset<T = unknown> {
  readonly id: string;
  readonly category: PresetCategory;
  readonly value: T;
  readonly expectAccepted: boolean;
  readonly rationale: string;
}

function lcg(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state;
  };
}

/**
 * Deterministic, seeded title presets covering boundary, edge, negative, and security inputs.
 * Never relies on unseeded randomness so every failing case is 100% replayable.
 */
export function createTitlePresets(maxLength = 80, seed = 2026): readonly PayloadPreset<unknown>[] {
  if (!Number.isInteger(maxLength) || maxLength < 1 || !Number.isSafeInteger(seed)) {
    throw new Error('Invalid createTitlePresets parameters');
  }
  const next = lcg(seed);
  const tag = String(next() % 10000).padStart(4, '0');
  return [
    {
      id: 'empty-string',
      category: 'boundary',
      value: '',
      expectAccepted: false,
      rationale: 'below minimum length (0)',
    },
    {
      id: 'whitespace-only',
      category: 'negative',
      value: '   \t\n  ',
      expectAccepted: false,
      rationale: 'trimmed value is empty',
    },
    {
      id: 'null-value',
      category: 'negative',
      value: null,
      expectAccepted: false,
      rationale: 'non-string null payload',
    },
    {
      id: 'numeric-value',
      category: 'negative',
      value: 42,
      expectAccepted: false,
      rationale: 'non-string numeric payload',
    },
    {
      id: 'max-boundary',
      category: 'boundary',
      value: 'a'.repeat(maxLength),
      expectAccepted: true,
      rationale: `exact maximum allowed length (${maxLength})`,
    },
    {
      id: 'over-max-boundary',
      category: 'boundary',
      value: 'a'.repeat(maxLength + 1),
      expectAccepted: false,
      rationale: `exceeds maximum allowed length (${maxLength + 1})`,
    },
    {
      id: 'unicode-combining',
      category: 'edge',
      value: `Café naïve 東京 #${tag}`,
      expectAccepted: true,
      rationale: 'multibyte Unicode and accented characters',
    },
    {
      id: 'rtl-bidi',
      category: 'edge',
      value: `مهمة اختبار ${tag}`,
      expectAccepted: true,
      rationale: 'right-to-left script handling',
    },
    {
      id: 'xss-img-onerror',
      category: 'security',
      value: `<img src=x onerror=alert(${tag})>`,
      expectAccepted: true,
      rationale: 'must be stored and rendered literally as text without executing HTML/JS',
    },
    {
      id: 'sql-injection-literal',
      category: 'security',
      value: `'; DROP TABLE todos; -- ${tag}`,
      expectAccepted: true,
      rationale: 'SQL metacharacters must be treated as plain data without server error',
    },
  ];
}

/** Deterministic malformed/adversarial request body presets for API negative testing. */
export function createMalformedBodyPresets(seed = 2026): readonly PayloadPreset<Record<string, unknown>>[] {
  const next = lcg(seed);
  const suffix = String(next() % 10000).padStart(4, '0');
  return [
    {
      id: 'missing-required-title',
      category: 'negative',
      value: {},
      expectAccepted: false,
      rationale: 'omits required title property',
    },
    {
      id: 'extra-privileged-field',
      category: 'security',
      value: { title: `Task ${suffix}`, role: 'admin', isAdmin: true },
      expectAccepted: false,
      rationale: 'mass-assignment / extra property must be rejected',
    },
    {
      id: 'nested-object-as-title',
      category: 'negative',
      value: { title: { $ne: '' } },
      expectAccepted: false,
      rationale: 'NoSQL-style object injection in string field',
    },
    {
      id: 'array-as-title',
      category: 'negative',
      value: { title: ['a', 'b'] },
      expectAccepted: false,
      rationale: 'array payload where scalar string is required',
    },
  ];
}
