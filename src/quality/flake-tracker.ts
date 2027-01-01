import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export interface QuarantineEntry {
  readonly id: string;
  readonly reason: string;
  readonly owner: string;
  readonly issue: string;
  readonly expiresAt: string;
}

export interface QuarantineManifest {
  readonly version: 1;
  readonly entries: readonly QuarantineEntry[];
}

export interface QuarantineValidationResult {
  readonly valid: boolean;
  readonly active: readonly QuarantineEntry[];
  readonly expired: readonly QuarantineEntry[];
  readonly errors: string[];
}

export interface ExecutionAttempt {
  readonly retry: number;
  readonly status: string;
  readonly durationMs?: number;
}

export interface ExecutionTestRecord {
  readonly id: string;
  readonly project: string;
  readonly title: string;
  readonly outcome: string;
  readonly attempts: readonly ExecutionAttempt[];
}

export interface ExecutionSnapshot {
  readonly version: 1;
  readonly status: string;
  readonly tests: readonly ExecutionTestRecord[];
}

export interface TestStabilityStat {
  readonly key: string;
  readonly project: string;
  readonly title: string;
  readonly runs: number;
  readonly passes: number;
  readonly failures: number;
  readonly flakes: number;
  readonly passRate: number;
  readonly flakeRate: number;
  readonly avgDurationMs: number;
  readonly p95DurationMs: number;
  readonly quarantined: boolean;
}

export interface FlakeAnalysisReport {
  readonly runsAnalyzed: number;
  readonly uniqueTests: number;
  readonly totalExecutions: number;
  readonly overallFlakeRate: number;
  readonly flakyTests: readonly TestStabilityStat[];
  readonly slowestTests: readonly TestStabilityStat[];
  readonly expiredQuarantines: readonly QuarantineEntry[];
  readonly unquarantinedFlakes: readonly TestStabilityStat[];
  readonly gate: boolean;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z)?$/;

/**
 * Strictly validates a quarantine manifest.
 * Time-boxed policy: expired quarantines fail closed so flaky tests cannot rot indefinitely.
 */
export function validateQuarantineManifest(
  raw: unknown,
  nowIso = new Date().toISOString(),
): QuarantineValidationResult {
  const errors: string[] = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { valid: false, active: [], expired: [], errors: ['Quarantine manifest must be an object'] };
  }
  const obj = raw as Record<string, unknown>;
  if (obj.version !== 1) errors.push('Quarantine manifest version must be 1');
  if (!Array.isArray(obj.entries)) {
    errors.push('Quarantine manifest entries must be an array');
    return { valid: false, active: [], expired: [], errors };
  }

  const nowMs = Date.parse(nowIso);
  if (Number.isNaN(nowMs)) throw new Error(`Invalid reference timestamp "${nowIso}"`);

  const seen = new Set<string>();
  const active: QuarantineEntry[] = [];
  const expired: QuarantineEntry[] = [];

  for (const item of obj.entries) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      errors.push('Quarantine entry must be an object');
      continue;
    }
    const e = item as Record<string, unknown>;
    const requiredStrings = ['id', 'reason', 'owner', 'issue', 'expiresAt'] as const;
    let entryBad = false;
    for (const field of requiredStrings) {
      if (typeof e[field] !== 'string' || !(e[field] as string).trim()) {
        errors.push(`Quarantine entry missing non-empty "${field}"`);
        entryBad = true;
      }
    }
    if (entryBad) continue;
    const entry = e as unknown as QuarantineEntry;
    if (seen.has(entry.id)) {
      errors.push(`Duplicate quarantine entry "${entry.id}"`);
      continue;
    }
    seen.add(entry.id);
    if (!ISO_DATE_RE.test(entry.expiresAt) || Number.isNaN(Date.parse(entry.expiresAt))) {
      errors.push(`Quarantine entry "${entry.id}" has invalid ISO expiresAt "${entry.expiresAt}"`);
      continue;
    }
    if (Date.parse(entry.expiresAt) <= nowMs) {
      expired.push(entry);
    } else {
      active.push(entry);
    }
  }

  return {
    valid: errors.length === 0 && expired.length === 0,
    active,
    expired,
    errors,
  };
}

export function loadQuarantineManifest(filePath = resolve('specs/quarantine.json')): QuarantineManifest {
  return JSON.parse(readFileSync(filePath, 'utf8')) as QuarantineManifest;
}

function percentile(values: readonly number[], p: number): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return Math.round(sorted[idx]);
}

/**
 * Aggregates historical execution snapshots to compute flake rates, p95 duration,
 * slowest tests, and fail-closed quarantine compliance.
 */
export function analyzeFlakeHistory(
  runs: readonly ExecutionSnapshot[],
  options: {
    quarantine?: QuarantineManifest;
    nowIso?: string;
    maxAllowedFlakeRate?: number;
    topSlowestCount?: number;
  } = {},
): FlakeAnalysisReport {
  const maxAllowedFlakeRate = options.maxAllowedFlakeRate ?? 0;
  const topSlowestCount = options.topSlowestCount ?? 10;
  const quarantineCheck = options.quarantine
    ? validateQuarantineManifest(options.quarantine, options.nowIso)
    : { valid: true, active: [], expired: [], errors: [] };

  const activeQuarantineIds = new Set(quarantineCheck.active.map((e) => e.id));
  const map = new Map<
    string,
    { project: string; title: string; runs: number; passes: number; failures: number; flakes: number; durations: number[] }
  >();

  let totalExecutions = 0;
  let totalFlakes = 0;

  for (const run of runs) {
    for (const t of run.tests) {
      const key = `${t.project}::${t.title}`;
      let rec = map.get(key);
      if (!rec) {
        rec = { project: t.project, title: t.title, runs: 0, passes: 0, failures: 0, flakes: 0, durations: [] };
        map.set(key, rec);
      }
      rec.runs++;
      totalExecutions++;
      const isFlaky = t.outcome === 'flaky' || t.attempts.length > 1;
      if (isFlaky) {
        rec.flakes++;
        totalFlakes++;
      } else if (t.outcome === 'expected') {
        rec.passes++;
      } else {
        rec.failures++;
      }
      const totalMs = t.attempts.reduce((sum, a) => sum + (a.durationMs ?? 0), 0);
      rec.durations.push(totalMs);
    }
  }

  const stats: TestStabilityStat[] = [...map.entries()].map(([key, rec]) => {
    const avg = rec.durations.length
      ? Math.round(rec.durations.reduce((a, b) => a + b, 0) / rec.durations.length)
      : 0;
    return {
      key,
      project: rec.project,
      title: rec.title,
      runs: rec.runs,
      passes: rec.passes,
      failures: rec.failures,
      flakes: rec.flakes,
      passRate: rec.runs ? Math.round((rec.passes / rec.runs) * 10000) / 10000 : 0,
      flakeRate: rec.runs ? Math.round((rec.flakes / rec.runs) * 10000) / 10000 : 0,
      avgDurationMs: avg,
      p95DurationMs: percentile(rec.durations, 95),
      quarantined: activeQuarantineIds.has(key) || activeQuarantineIds.has(rec.title),
    };
  });

  const flakyTests = stats
    .filter((s) => s.flakes > 0)
    .sort((a, b) => b.flakeRate - a.flakeRate || a.key.localeCompare(b.key));

  const slowestTests = [...stats]
    .sort((a, b) => b.p95DurationMs - a.p95DurationMs || a.key.localeCompare(b.key))
    .slice(0, topSlowestCount);

  const unquarantinedFlakes = flakyTests.filter((s) => !s.quarantined && s.flakeRate > maxAllowedFlakeRate);
  const overallFlakeRate = totalExecutions ? Math.round((totalFlakes / totalExecutions) * 10000) / 10000 : 0;

  return {
    runsAnalyzed: runs.length,
    uniqueTests: stats.length,
    totalExecutions,
    overallFlakeRate,
    flakyTests,
    slowestTests,
    expiredQuarantines: quarantineCheck.expired,
    unquarantinedFlakes,
    gate: quarantineCheck.valid && unquarantinedFlakes.length === 0,
  };
}
