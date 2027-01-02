import { createHash } from 'node:crypto';

export interface FlagVariant {
  readonly name: string;
  readonly weight: number;
}

export interface FlagSpec {
  readonly key: string;
  readonly controlVariant: string;
  readonly variants: readonly FlagVariant[];
  readonly killSwitch?: boolean;
  readonly overrides?: Record<string, string>;
}

export interface FlagEvaluation {
  readonly flag: string;
  readonly variant: string;
  readonly reason: 'kill-switch' | 'override' | 'rollout';
  readonly bucket: number | null;
  readonly killSwitchActive: boolean;
}

export interface ExposureParityReport {
  readonly ok: boolean;
  readonly totalRollout: number;
  readonly counts: Record<string, number>;
  readonly maxDeviationPct: number;
  readonly errors: string[];
}

/** Validates a multi-armed feature-flag specification fail-closed. */
export function validateFlagSpec(spec: FlagSpec): void {
  if (!spec || typeof spec !== 'object') {
    throw new Error('Flag spec must be an object');
  }
  if (typeof spec.key !== 'string' || !spec.key.trim()) {
    throw new Error('Flag key is required');
  }
  if (!Array.isArray(spec.variants) || spec.variants.length < 2) {
    throw new Error('Flag must define at least 2 variants');
  }
  const names = new Set<string>();
  let totalWeight = 0;
  for (const variant of spec.variants) {
    if (!variant || typeof variant.name !== 'string' || !variant.name.trim()) {
      throw new Error('Variant name is required');
    }
    if (names.has(variant.name)) {
      throw new Error(`Duplicate variant "${variant.name}"`);
    }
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
export function evaluateFeatureFlag(spec: FlagSpec, subjectId: string): FlagEvaluation {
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

/** Verifies observed rollout exposures match configured weights within tolerance (SRM guard). */
export function verifyExposureParity(
  evaluations: readonly FlagEvaluation[],
  spec: FlagSpec,
  tolerancePct = 5,
): ExposureParityReport {
  validateFlagSpec(spec);
  if (!Number.isFinite(tolerancePct) || tolerancePct < 0) {
    throw new Error('tolerancePct must be a non-negative finite number');
  }
  const errors: string[] = [];
  const counts: Record<string, number> = Object.fromEntries(spec.variants.map((v) => [v.name, 0]));
  const rollout = evaluations.filter((ev) => ev.reason === 'rollout');

  for (const ev of rollout) {
    if (ev.flag !== spec.key) {
      errors.push(`Unexpected flag "${ev.flag}" (expected "${spec.key}")`);
      continue;
    }
    if (!Object.hasOwn(counts, ev.variant)) {
      errors.push(`Unknown variant "${ev.variant}"`);
      continue;
    }
    counts[ev.variant] += 1;
  }

  if (rollout.length === 0) {
    errors.push('No rollout evaluations supplied for exposure parity check');
    return { ok: false, totalRollout: 0, counts, maxDeviationPct: 0, errors };
  }

  let maxDeviationPct = 0;
  for (const variant of spec.variants) {
    const actualPct = (counts[variant.name] / rollout.length) * 100;
    const deviation = Math.abs(actualPct - variant.weight);
    if (deviation > maxDeviationPct) maxDeviationPct = deviation;
    if (deviation > tolerancePct) {
      errors.push(
        `Sample ratio mismatch for "${variant.name}": observed ${actualPct.toFixed(2)}% vs expected ${variant.weight}%`,
      );
    }
  }

  return {
    ok: errors.length === 0,
    totalRollout: rollout.length,
    counts,
    maxDeviationPct: Number(maxDeviationPct.toFixed(2)),
    errors,
  };
}
