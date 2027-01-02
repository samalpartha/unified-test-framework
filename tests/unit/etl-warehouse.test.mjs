import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  cleanseAndDeduplicateStaging,
  applyScdType2Dimension,
  verifyScd2Invariants,
  buildWarehouseMart,
  backfillLateDimension,
} from '../../src/data/etl-pipeline.ts';
import { reconcile } from '../../packages/quality-core/index.mjs';

test('Stage 1 cleanses, normalizes, deduplicates, and conserves record counts', () => {
  const raw = [
    { recordId: 'r1', claimId: 'C-1', memberId: 'M-1', planCode: ' hmo ', serviceDate: '2026-01-15', amountCents: 5000 },
    { recordId: 'r2', claimId: 'C-1', memberId: 'M-1', planCode: 'HMO', serviceDate: '2026-01-15', amountCents: 9999 },
    { recordId: 'r3', claimId: 'C-2', memberId: 'M-2', planCode: 'ppo', serviceDate: '2026-02-01', amountCents: 12000 },
    { recordId: 'r4', claimId: 'C-3', memberId: '', planCode: 'HMO', serviceDate: '2026-02-01', amountCents: 100 },
    { recordId: 'r5', claimId: 'C-4', memberId: 'M-3', planCode: 'EPO', serviceDate: '2026-02-30', amountCents: 100 },
    { recordId: 'r6', claimId: 'C-5', memberId: 'M-3', planCode: 'EPO', serviceDate: '2026-02-05', amountCents: -10 },
  ];

  const staged = cleanseAndDeduplicateStaging(raw);
  assert.equal(staged.conserved, true);
  assert.equal(staged.accepted.length, 2);
  assert.equal(staged.duplicates.length, 1);
  assert.equal(staged.rejected.length, 3);
  assert.equal(staged.accepted[0].planCode, 'HMO');
  assert.equal(staged.accepted[0].amountCents, 5000);
  assert.equal(staged.accepted[1].planCode, 'PPO');
  assert.equal(staged.stagingTotalCents, 17000);
});

test('Stage 2 applies SCD Type 2 history, idempotency, out-of-order rejection, and invariants', () => {
  let dim = applyScdType2Dimension([], [
    { memberId: 'M-1', planCode: 'hmo', changeDate: '2026-01-01' },
    { memberId: 'M-2', planCode: 'ppo', changeDate: '2026-01-01' },
  ]);
  assert.equal(dim.length, 2);
  assert.deepEqual(verifyScd2Invariants(dim), { valid: true, errors: [] });

  // Idempotent replay produces no extra rows.
  dim = applyScdType2Dimension(dim, [{ memberId: 'M-1', planCode: 'HMO', changeDate: '2026-01-10' }]);
  assert.equal(dim.length, 2);

  // Plan change closes v1 and inserts v2.
  dim = applyScdType2Dimension(dim, [{ memberId: 'M-1', planCode: 'PPO', changeDate: '2026-02-01' }]);
  assert.equal(dim.length, 3);
  const m1 = dim.filter((r) => r.memberId === 'M-1').sort((a, b) => a.version - b.version);
  assert.equal(m1[0].isCurrent, false);
  assert.equal(m1[0].effectiveTo, '2026-02-01');
  assert.equal(m1[1].isCurrent, true);
  assert.equal(m1[1].effectiveFrom, '2026-02-01');
  assert.equal(m1[1].effectiveTo, null);
  assert.deepEqual(verifyScd2Invariants(dim), { valid: true, errors: [] });

  // Fail closed on out-of-order change and invalid event.
  assert.throws(() => applyScdType2Dimension(dim, [{ memberId: 'M-1', planCode: 'EPO', changeDate: '2026-01-15' }]));
  assert.throws(() => applyScdType2Dimension(dim, [{ memberId: '', planCode: 'EPO', changeDate: '2026-03-01' }]));

  // Invariant verifier catches corrupted history.
  const corrupted = [
    { ...m1[0], isCurrent: true },
    { ...m1[1], version: 4 },
  ];
  const check = verifyScd2Invariants(corrupted);
  assert.equal(check.valid, false);
  assert.ok(check.errors.length >= 2);
});

test('Stage 3 handles late-arriving members, backfill, and SQLite multi-table reconciliation', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'utf-etl-'));
  let db;
  t.after(() => {
    db?.close();
    rmSync(dir, { recursive: true, force: true });
  });

  const raw = [
    { recordId: 'r1', claimId: 'C-101', memberId: 'M-1', planCode: 'HMO', serviceDate: '2026-01-20', amountCents: 4000 },
    { recordId: 'r2', claimId: 'C-102', memberId: 'M-1', planCode: 'PPO', serviceDate: '2026-02-15', amountCents: 7500 },
    { recordId: 'r3', claimId: 'C-103', memberId: 'M-LATE', planCode: 'EPO', serviceDate: '2026-02-10', amountCents: 3000 },
    { recordId: 'r4', claimId: 'C-104', memberId: 'M-BAD', planCode: 'EPO', serviceDate: 'invalid', amountCents: 500 },
    { recordId: 'r5', claimId: 'C-101', memberId: 'M-1', planCode: 'HMO', serviceDate: '2026-01-20', amountCents: 4000 },
  ];

  const staged = cleanseAndDeduplicateStaging(raw);
  const dimInitial = applyScdType2Dimension([], [
    { memberId: 'M-1', planCode: 'HMO', changeDate: '2026-01-01' },
    { memberId: 'M-1', planCode: 'PPO', changeDate: '2026-02-01' },
  ]);

  const warehouse = buildWarehouseMart(staged.accepted, dimInitial);
  assert.equal(warehouse.conserved, true);
  assert.equal(warehouse.stagingTotalCents, 14500);
  assert.equal(warehouse.factTotalCents, 14500);
  assert.equal(warehouse.martTotalCents, 14500);

  const lateFact = warehouse.facts.find((f) => f.claimId === 'C-103');
  assert.equal(lateFact.inferredMember, true);

  const backfilledDim = backfillLateDimension(warehouse.dimensions, 'M-LATE', 'EPO', '2026-02-01');
  assert.equal(backfilledDim.some((r) => r.inferred), false);
  assert.deepEqual(verifyScd2Invariants(backfilledDim), { valid: true, errors: [] });
  assert.throws(() => backfillLateDimension(backfilledDim, 'M-LATE', 'EPO', '2026-02-01'));
  assert.throws(() => backfillLateDimension(warehouse.dimensions, 'M-LATE', '', '2026-02-01'));

  // Persist into real SQLite warehouse tables and reconcile staging vs fact vs mart.
  db = new DatabaseSync(join(dir, 'warehouse.sqlite'));
  db.exec(`
    CREATE TABLE stg_claims (claim_id TEXT PRIMARY KEY, member_id TEXT NOT NULL, plan_code TEXT NOT NULL, service_date TEXT NOT NULL, amount_cents INTEGER NOT NULL);
    CREATE TABLE stg_rejected (record_id TEXT NOT NULL, claim_id TEXT NOT NULL, reason TEXT NOT NULL);
    CREATE TABLE dim_member_scd2 (surrogate_key INTEGER PRIMARY KEY, member_id TEXT NOT NULL, plan_code TEXT NOT NULL, effective_from TEXT NOT NULL, effective_to TEXT, is_current INTEGER NOT NULL, version INTEGER NOT NULL, inferred INTEGER NOT NULL);
    CREATE TABLE fact_claims (claim_id TEXT PRIMARY KEY, member_sk INTEGER NOT NULL REFERENCES dim_member_scd2(surrogate_key), plan_code TEXT NOT NULL, service_date TEXT NOT NULL, amount_cents INTEGER NOT NULL);
    CREATE TABLE mart_plan_totals (plan_code TEXT PRIMARY KEY, claim_count INTEGER NOT NULL, total_cents INTEGER NOT NULL);
  `);

  const insStg = db.prepare('INSERT INTO stg_claims VALUES (?, ?, ?, ?, ?)');
  for (const r of staged.accepted) insStg.run(r.claimId, r.memberId, r.planCode, r.serviceDate, r.amountCents);
  const insRej = db.prepare('INSERT INTO stg_rejected VALUES (?, ?, ?)');
  for (const r of staged.rejected) insRej.run(r.recordId, r.claimId, r.reason);
  const insDim = db.prepare('INSERT INTO dim_member_scd2 VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  for (const r of backfilledDim) {
    insDim.run(r.surrogateKey, r.memberId, r.planCode, r.effectiveFrom, r.effectiveTo, r.isCurrent ? 1 : 0, r.version, r.inferred ? 1 : 0);
  }
  const insFact = db.prepare('INSERT INTO fact_claims VALUES (?, ?, ?, ?, ?)');
  for (const f of warehouse.facts) insFact.run(f.claimId, f.memberSurrogateKey, f.planCode, f.serviceDate, f.amountCents);
  const insMart = db.prepare('INSERT INTO mart_plan_totals VALUES (?, ?, ?)');
  for (const m of warehouse.martByPlan) insMart.run(m.planCode, m.claimCount, m.totalCents);

  const stgRows = db.prepare('SELECT claim_id AS id, plan_code AS planCode, amount_cents AS amountCents FROM stg_claims ORDER BY claim_id').all();
  const factRows = db.prepare('SELECT claim_id AS id, plan_code AS planCode, amount_cents AS amountCents FROM fact_claims ORDER BY claim_id').all();
  const rec = reconcile(stgRows, factRows, { key: 'id', fields: ['planCode', 'amountCents'], amount: 'amountCents' });
  assert.equal(rec.ok, true);
  assert.deepEqual(rec.totals, { source: 14500, target: 14500 });

  const martSum = db.prepare('SELECT SUM(total_cents) AS total FROM mart_plan_totals').get().total;
  assert.equal(martSum, 14500);
});
