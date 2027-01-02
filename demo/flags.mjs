import { createHash } from 'node:crypto';

export const DEFAULT_FLAG_SPEC = {
  key: 'task-layout-v2',
  controlVariant: 'A',
  variants: [
    { name: 'A', weight: 50 },
    { name: 'B', weight: 30 },
    { name: 'C', weight: 20 },
  ],
  killSwitch: false,
  overrides: {},
};

/** Validates a multi-armed feature-flag specification fail-closed. */
export function validateFlagSpec(spec) {
  if (!spec || typeof spec !== 'object') throw new Error('Flag spec must be an object');
  if (typeof spec.key !== 'string' || !spec.key.trim()) throw new Error('Flag key is required');
  if (!Array.isArray(spec.variants) || spec.variants.length < 2) {
    throw new Error('Flag must define at least 2 variants');
  }
  const names = new Set();
  let totalWeight = 0;
  for (const variant of spec.variants) {
    if (!variant || typeof variant.name !== 'string' || !variant.name.trim()) {
      throw new Error('Variant name is required');
    }
    if (names.has(variant.name)) throw new Error(`Duplicate variant "${variant.name}"`);
    names.add(variant.name);
    if (!Number.isSafeInteger(variant.weight) || variant.weight < 0 || variant.weight > 100) {
      throw new Error(`Invalid weight for variant "${variant.name}"`);
    }
    totalWeight += variant.weight;
  }
  if (totalWeight !== 100) {
    throw new Error(`Variant weights must sum to 100 (got ${totalWeight})`);
  }
  if (!names.has(spec.controlVariant)) {
    throw new Error(`Unknown controlVariant "${spec.controlVariant}"`);
  }
  if (spec.overrides !== undefined) {
    if (!spec.overrides || typeof spec.overrides !== 'object' || Array.isArray(spec.overrides)) {
      throw new Error('overrides must be a plain object');
    }
    for (const [subject, target] of Object.entries(spec.overrides)) {
      if (!subject || !names.has(target)) {
        throw new Error(`Invalid override "${subject}" -> "${target}"`);
      }
    }
  }
}

/** Deterministically evaluates a multi-armed feature flag with kill-switch and subject overrides. */
export function evaluateFeatureFlag(spec, subjectId) {
  validateFlagSpec(spec);
  if (typeof subjectId !== 'string' || !subjectId.length) {
    throw new Error('subjectId is required');
  }
  if (spec.killSwitch === true) {
    return {
      flag: spec.key,
      variant: spec.controlVariant,
      reason: 'kill-switch',
      bucket: null,
      killSwitchActive: true,
    };
  }
  if (spec.overrides && Object.hasOwn(spec.overrides, subjectId)) {
    return {
      flag: spec.key,
      variant: spec.overrides[subjectId],
      reason: 'override',
      bucket: null,
      killSwitchActive: false,
    };
  }
  const bucket = createHash('sha256').update(`${spec.key}:${subjectId}`).digest().readUInt32BE(0) % 100;
  let cursor = 0;
  let chosen = spec.controlVariant;
  for (const variant of spec.variants) {
    cursor += variant.weight;
    if (bucket < cursor) {
      chosen = variant.name;
      break;
    }
  }
  return {
    flag: spec.key,
    variant: chosen,
    reason: 'rollout',
    bucket,
    killSwitchActive: false,
  };
}
