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

export const DEFAULT_FLAG_SPEC: FlagSpec;
export function validateFlagSpec(spec: FlagSpec): void;
export function evaluateFeatureFlag(spec: FlagSpec, subjectId: string): FlagEvaluation;
