/** Multi-stage deterministic warehouse ETL pipeline with SCD Type 2 invariants and monetary conservation. */

export interface RawClaimRecord {
  readonly recordId: string;
  readonly claimId: string;
  readonly memberId: string;
  readonly planCode: string;
  readonly serviceDate: string;
  readonly amountCents: number;
}

export interface StagedClaim {
  readonly recordId: string;
  readonly claimId: string;
  readonly memberId: string;
  readonly planCode: string;
  readonly serviceDate: string;
  readonly amountCents: number;
}

export interface RejectedClaim {
  readonly recordId: string;
  readonly claimId: string;
  readonly reason: string;
}

export interface StagingResult {
  readonly accepted: StagedClaim[];
  readonly duplicates: RawClaimRecord[];
  readonly rejected: RejectedClaim[];
  readonly stagingTotalCents: number;
  readonly conserved: boolean;
}

export interface MemberScd2Row {
  readonly surrogateKey: number;
  readonly memberId: string;
  readonly planCode: string;
  readonly effectiveFrom: string;
  readonly effectiveTo: string | null;
  readonly isCurrent: boolean;
  readonly version: number;
  readonly inferred: boolean;
}

export interface MemberChangeEvent {
  readonly memberId: string;
  readonly planCode: string;
  readonly changeDate: string;
}

export interface Scd2InvariantReport {
  readonly valid: boolean;
  readonly errors: string[];
}

export interface FactClaimRow {
  readonly claimId: string;
  readonly memberSurrogateKey: number;
  readonly memberId: string;
  readonly planCode: string;
  readonly serviceDate: string;
  readonly amountCents: number;
  readonly inferredMember: boolean;
}

export interface PlanMartRow {
  readonly planCode: string;
  readonly claimCount: number;
  readonly totalCents: number;
}

export interface WarehouseMartResult {
  readonly dimensions: MemberScd2Row[];
  readonly facts: FactClaimRow[];
  readonly martByPlan: PlanMartRow[];
  readonly stagingTotalCents: number;
  readonly factTotalCents: number;
  readonly martTotalCents: number;
  readonly conserved: boolean;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !ISO_DATE_RE.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function normalizeCode(value: unknown): string {
  return typeof value === 'string' ? value.trim().toUpperCase() : '';
}

function nextSurrogateKey(rows: readonly MemberScd2Row[]): number {
  let max = 0;
  for (const row of rows) {
    if (row.surrogateKey > max) max = row.surrogateKey;
  }
  return max + 1;
}

/**
 * Stage 1: Validate, normalize, and deduplicate raw staging claims.
 * First valid record per claimId wins; subsequent valid duplicates go to `duplicates`;
 * invalid rows go to `rejected` with an explicit reason.
 */
export function cleanseAndDeduplicateStaging(raw: readonly RawClaimRecord[]): StagingResult {
  const accepted: StagedClaim[] = [];
  const duplicates: RawClaimRecord[] = [];
  const rejected: RejectedClaim[] = [];
  const seenClaims = new Set<string>();
  let stagingTotalCents = 0;

  for (const record of raw) {
    const recordId = typeof record.recordId === 'string' ? record.recordId.trim() : '';
    const claimId = typeof record.claimId === 'string' ? record.claimId.trim() : '';
    const memberId = typeof record.memberId === 'string' ? record.memberId.trim() : '';
    const planCode = normalizeCode(record.planCode);

    if (!recordId || !claimId || !memberId || !planCode) {
      rejected.push({ recordId, claimId, reason: 'missing required identifier or planCode' });
      continue;
    }
    if (!isValidIsoDate(record.serviceDate)) {
      rejected.push({ recordId, claimId, reason: 'invalid serviceDate format' });
      continue;
    }
    if (!Number.isSafeInteger(record.amountCents) || record.amountCents < 0) {
      rejected.push({ recordId, claimId, reason: 'amountCents must be a non-negative safe integer' });
      continue;
    }

    if (seenClaims.has(claimId)) {
      duplicates.push(record);
      continue;
    }

    seenClaims.add(claimId);
    if (!Number.isSafeInteger(stagingTotalCents + record.amountCents)) {
      throw new Error('Staging monetary total overflow');
    }
    stagingTotalCents += record.amountCents;
    accepted.push({
      recordId,
      claimId,
      memberId,
      planCode,
      serviceDate: record.serviceDate,
      amountCents: record.amountCents,
    });
  }

  const conserved = raw.length === accepted.length + duplicates.length + rejected.length;
  return { accepted, duplicates, rejected, stagingTotalCents, conserved };
}

/**
 * Stage 2: Apply SCD Type 2 dimension updates for member plan changes.
 * Closes prior current row and inserts version + 1 on planCode change; idempotent when unchanged;
 * fails closed if changeDate precedes the current row's effectiveFrom.
 */
export function applyScdType2Dimension(
  existing: readonly MemberScd2Row[],
  incoming: readonly MemberChangeEvent[],
): MemberScd2Row[] {
  const rows: MemberScd2Row[] = existing.map((row) => ({ ...row }));
  let nextKey = nextSurrogateKey(rows);

  for (const event of incoming) {
    const memberId = event.memberId.trim();
    const planCode = normalizeCode(event.planCode);
    if (!memberId || !planCode || !isValidIsoDate(event.changeDate)) {
      throw new Error(`Invalid SCD2 change event for member "${event.memberId}"`);
    }

    const currentIndex = rows.findIndex((r) => r.memberId === memberId && r.isCurrent);
    if (currentIndex === -1) {
      rows.push({
        surrogateKey: nextKey++,
        memberId,
        planCode,
        effectiveFrom: event.changeDate,
        effectiveTo: null,
        isCurrent: true,
        version: 1,
        inferred: false,
      });
      continue;
    }

    const current = rows[currentIndex];
    if (event.changeDate < current.effectiveFrom) {
      throw new Error(
        `Out-of-order SCD2 change for member "${memberId}": ${event.changeDate} < ${current.effectiveFrom}`,
      );
    }
    if (current.planCode === planCode) {
      continue;
    }

    rows[currentIndex] = {
      ...current,
      effectiveTo: event.changeDate,
      isCurrent: false,
    };
    rows.push({
      surrogateKey: nextKey++,
      memberId,
      planCode,
      effectiveFrom: event.changeDate,
      effectiveTo: null,
      isCurrent: true,
      version: current.version + 1,
      inferred: false,
    });
  }

  return rows;
}

/**
 * Verifies SCD Type 2 structural invariants:
 * - exactly 1 current row per member with effectiveTo === null
 * - contiguous non-overlapping [effectiveFrom, effectiveTo) windows
 * - strictly sequential versions 1..k per member
 */
export function verifyScd2Invariants(rows: readonly MemberScd2Row[]): Scd2InvariantReport {
  const errors: string[] = [];
  const byMember = new Map<string, MemberScd2Row[]>();

  for (const row of rows) {
    const list = byMember.get(row.memberId) ?? [];
    list.push(row);
    byMember.set(row.memberId, list);
  }

  for (const [memberId, memberRows] of byMember) {
    const currents = memberRows.filter((r) => r.isCurrent);
    if (currents.length !== 1) {
      errors.push(`Member "${memberId}" has ${currents.length} current rows (expected 1)`);
    }
    const sorted = [...memberRows].sort((a, b) => a.version - b.version);
    for (let i = 0; i < sorted.length; i++) {
      const row = sorted[i];
      const expectedVersion = i + 1;
      if (row.version !== expectedVersion) {
        errors.push(`Member "${memberId}" expected version ${expectedVersion}, found ${row.version}`);
      }
      if (row.isCurrent && row.effectiveTo !== null) {
        errors.push(`Member "${memberId}" v${row.version} isCurrent=true must have effectiveTo=null`);
      }
      if (!row.isCurrent && row.effectiveTo === null) {
        errors.push(`Member "${memberId}" v${row.version} isCurrent=false must have effectiveTo set`);
      }
      if (row.effectiveTo !== null && row.effectiveTo < row.effectiveFrom) {
        errors.push(`Member "${memberId}" v${row.version} has effectiveTo < effectiveFrom`);
      }
      if (i > 0) {
        const prev = sorted[i - 1];
        if (prev.effectiveTo !== row.effectiveFrom) {
          errors.push(
            `Member "${memberId}" gap/overlap between v${prev.version} (${prev.effectiveTo}) and v${row.version} (${row.effectiveFrom})`,
          );
        }
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Upgrades an inferred placeholder dimension row once late-arriving member data lands.
 */
export function backfillLateDimension(
  dimRows: readonly MemberScd2Row[],
  memberId: string,
  realPlanCode: string,
  effectiveFrom: string,
): MemberScd2Row[] {
  const normalizedPlan = normalizeCode(realPlanCode);
  if (!memberId.trim() || !normalizedPlan || !isValidIsoDate(effectiveFrom)) {
    throw new Error('Invalid backfill parameters');
  }
  const idx = dimRows.findIndex((r) => r.memberId === memberId && r.inferred);
  if (idx === -1) {
    throw new Error(`No inferred dimension row found for member "${memberId}"`);
  }
  const target = dimRows[idx];
  const updated: MemberScd2Row = {
    ...target,
    planCode: normalizedPlan,
    effectiveFrom,
    inferred: false,
  };
  const next = [...dimRows];
  next[idx] = updated;
  return next;
}

/**
 * Stage 3: Build warehouse facts and plan-level mart by resolving memberId + serviceDate
 * to the active SCD Type 2 surrogateKey. Inserts an inferred placeholder row when a member
 * is absent or the serviceDate predates their earliest known effectiveFrom.
 */
export function buildWarehouseMart(
  acceptedClaims: readonly StagedClaim[],
  dimRows: readonly MemberScd2Row[],
): WarehouseMartResult {
  const dimensions: MemberScd2Row[] = dimRows.map((r) => ({ ...r }));
  let nextKey = nextSurrogateKey(dimensions);
  const facts: FactClaimRow[] = [];
  let stagingTotalCents = 0;
  let factTotalCents = 0;

  for (const claim of acceptedClaims) {
    stagingTotalCents += claim.amountCents;

    let matched = dimensions.find(
      (r) =>
        r.memberId === claim.memberId &&
        r.effectiveFrom <= claim.serviceDate &&
        (r.effectiveTo === null || claim.serviceDate < r.effectiveTo),
    );

    if (!matched) {
      const existingForMember = dimensions.filter((r) => r.memberId === claim.memberId);
      const earliest = existingForMember.sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom))[0];
      const inferredRow: MemberScd2Row = {
        surrogateKey: nextKey++,
        memberId: claim.memberId,
        planCode: 'UNKNOWN',
        effectiveFrom: claim.serviceDate,
        effectiveTo: earliest ? earliest.effectiveFrom : null,
        isCurrent: !earliest,
        version: earliest ? 1 : 1,
        inferred: true,
      };
      if (earliest) {
        for (let i = 0; i < dimensions.length; i++) {
          if (dimensions[i].memberId === claim.memberId) {
            dimensions[i] = { ...dimensions[i], version: dimensions[i].version + 1 };
          }
        }
      }
      dimensions.push(inferredRow);
      matched = inferredRow;
    }

    const factPlanCode = matched.inferred ? claim.planCode : matched.planCode;
    facts.push({
      claimId: claim.claimId,
      memberSurrogateKey: matched.surrogateKey,
      memberId: claim.memberId,
      planCode: factPlanCode,
      serviceDate: claim.serviceDate,
      amountCents: claim.amountCents,
      inferredMember: matched.inferred,
    });
    factTotalCents += claim.amountCents;
  }

  const martMap = new Map<string, { claimCount: number; totalCents: number }>();
  for (const fact of facts) {
    const agg = martMap.get(fact.planCode) ?? { claimCount: 0, totalCents: 0 };
    agg.claimCount += 1;
    agg.totalCents += fact.amountCents;
    martMap.set(fact.planCode, agg);
  }

  const martByPlan: PlanMartRow[] = [...martMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([planCode, agg]) => ({ planCode, claimCount: agg.claimCount, totalCents: agg.totalCents }));

  const martTotalCents = martByPlan.reduce((sum, row) => sum + row.totalCents, 0);
  const conserved = stagingTotalCents === factTotalCents && factTotalCents === martTotalCents;

  return {
    dimensions,
    facts,
    martByPlan,
    stagingTotalCents,
    factTotalCents,
    martTotalCents,
    conserved,
  };
}
