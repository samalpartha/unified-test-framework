// Deliberately bounded synthetic interoperability and payer test oracles.
// No live patient data, clinical decisions or standards certification.
const record = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const syntheticId = x => typeof x === 'string' && /^TEST-[A-Za-z0-9.-]{1,59}$/.test(x);
const requireInput = (condition, code) => { if (!condition) throw new Error(code); };
const boundedArray = a => Array.isArray(a) && a.length > 0 && a.length <= 1000;
const supported = new Set(['Patient','Coverage','Claim','ExplanationOfBenefit']);
const status = new Set(['active','cancelled','draft','entered-in-error']);

// Closed synthetic R4 collection: only local relative references are accepted.
export function validateHealthcareBundle(bundle) {
  requireInput(record(bundle) && bundle.resourceType === 'Bundle' &&
    bundle.type === 'collection' && boundedArray(bundle.entry), 'FHIR_COLLECTION');
  const index = new Map();
  const types = new Set();
  for (const entry of bundle.entry) {
    const r = entry?.resource;
    requireInput(record(r) && supported.has(r.resourceType) && syntheticId(r.id), 'FHIR_RESOURCE');
    const key = r.resourceType + '/' + r.id;
    requireInput(!index.has(key), 'FHIR_DUPLICATE_RESOURCE');
    index.set(key, r);
    types.add(r.resourceType);
  }
  requireInput(types.size === supported.size, 'FHIR_MISSING_RESOURCE_TYPE');
  const resolve = (ref, type) => {
    const key = ref?.reference;
    requireInput(typeof key === 'string' && key.startsWith(type + '/') && index.has(key), 'FHIR_UNRESOLVED_REFERENCE');
    return index.get(key);
  };
  const insurance = (r, patient) => {
    requireInput(boundedArray(r.insurance), 'FHIR_INSURANCE');
    const seen = new Set();
    for (const item of r.insurance) {
      const coverage = resolve(item?.coverage, 'Coverage');
      requireInput(!seen.has(coverage.id), 'FHIR_DUPLICATE_COVERAGE');
      seen.add(coverage.id);
      requireInput(resolve(coverage.beneficiary, 'Patient') === patient, 'FHIR_PATIENT_MISMATCH');
    }
    return seen;
  };
  for (const r of index.values()) {
    if (r.resourceType === 'Patient') continue;
    requireInput(status.has(r.status), 'FHIR_STATUS');
    if (r.resourceType === 'Coverage') {
      resolve(r.beneficiary, 'Patient');
      continue;
    }
    const patient = resolve(r.patient, 'Patient');
    const coverageIds = insurance(r, patient);
    if (r.resourceType === 'ExplanationOfBenefit') {
      requireInput(['queued','complete','error','partial'].includes(r.outcome), 'FHIR_OUTCOME');
      const claim = resolve(r.claim, 'Claim');
      requireInput(resolve(claim.patient, 'Patient') === patient, 'FHIR_PATIENT_MISMATCH');
      const claimCoverage = insurance(claim, patient);
      requireInput(claimCoverage.size === coverageIds.size &&
        [...coverageIds].every(id => claimCoverage.has(id)), 'FHIR_COVERAGE_MISMATCH');
    }
  }
  return { resources: index.size };
}

// Single ST/SE transaction-set fragments, not complete ISA/GS interchange or guide validation.
const ediTypes = new Set(['270','271','276','277','278','820','834','835','837']);
export function parseHealthcareTransaction(text) {
  requireInput(typeof text === 'string' && text.length <= 100000 &&
    text.endsWith('~') && !/[\r\n\x00-\x1f]/.test(text), 'EDI_FORMAT');
  const segments = text.slice(0,-1).split('~').map(s => s.split('*'));
  requireInput(segments.length >= 3 && segments.length <= 1000 &&
    segments.every(s => /^[A-Z][A-Z0-9]{1,2}$/.test(s[0])), 'EDI_SEGMENTS');
  const [st, ...rest] = segments;
  const se = rest.at(-1);
  requireInput(st[0] === 'ST' && se[0] === 'SE' && ediTypes.has(st[1]), 'EDI_ENVELOPE');
  requireInput(/^[A-Za-z0-9]{4,9}$/.test(st[2] ?? '') && st[2] === se[2], 'EDI_CONTROL');
  requireInput(/^\d+$/.test(se[1] ?? '') && Number(se[1]) === segments.length, 'EDI_COUNT');
  const body = rest.slice(0,-1);
  requireInput(!body.some(s => ['ST','SE','ISA','IEA','GS','GE'].includes(s[0])), 'EDI_NESTED');
  return { type: st[1], body };
}

export function correlateHealthcareTransactions(request, response) {
  const a = parseHealthcareTransaction(request), b = parseHealthcareTransaction(response);
  const pairs = { '270':'271', '276':'277', '837':'835' };
  requireInput(Object.hasOwn(pairs,a.type) && pairs[a.type] === b.type, 'EDI_PAIR');
  // Synthetic single-claim CLM01/CLP01 or single trace TRN02 fixture profile.
  const claim = a.type === '837';
  const ids = (txn, tag, field) => {
    const rows = txn.body.filter(s => s[0] === tag);
    requireInput(boundedArray(rows) && (claim || rows.length === 1), 'EDI_CORRELATION_SEGMENT');
    const values = rows.map(row => row[field]);
    requireInput(values.every(syntheticId) && new Set(values).size === values.length, 'EDI_CORRELATION_ID');
    return new Set(values);
  };
  const left = ids(a, claim ? 'CLM' : 'TRN', claim ? 1 : 2);
  const right = ids(b, claim ? 'CLP' : 'TRN', claim ? 1 : 2);
  requireInput(left.size === right.size && [...left].every(id => right.has(id)), 'EDI_CORRELATION_MISMATCH');
  return { matched: left.size };
}

// Fixed-delimiter HL7 v2.5.1 ADT A01 and original-mode ACK fixture profile.
function parseHl7(message) {
  requireInput(typeof message === 'string' && message.length <= 100000 &&
    message.endsWith('\r') && !/[\n\x00-\x0c\x0e-\x1f]/.test(message), 'HL7_FORMAT');
  const segments = message.slice(0,-1).split('\r').map(s => s.split('|'));
  const msh = segments[0];
  requireInput(segments.length >= 2 && segments.length <= 1000 &&
    segments.every(s => /^[A-Z][A-Z0-9]{2}$/.test(s[0])) &&
    msh[0] === 'MSH' && msh[1] === '^~\\&' && msh[11] === '2.5.1' &&
    msh[10] === 'T' && syntheticId(msh[9]) &&
    !segments.slice(1).some(s => s[0] === 'MSH'), 'HL7_HEADER');
  return { type:msh[8], id:msh[9], sender:msh[2], receiver:msh[4], segments:segments.slice(1) };
}
export function correlateAdtAcknowledgment(message, acknowledgement) {
  const a = parseHl7(message), b = parseHl7(acknowledgement);
  requireInput(a.type === 'ADT^A01^ADT_A01' && b.type === 'ACK^A01^ACK', 'HL7_TYPE');
  const pid = a.segments.filter(s => s[0] === 'PID');
  const msa = b.segments.filter(s => s[0] === 'MSA');
  requireInput(pid.length === 1 && syntheticId(pid[0][3]?.split('^')[0]) &&
    msa.length === 1 && ['AA','AE','AR'].includes(msa[0][1]), 'HL7_SEGMENTS');
  requireInput(msa[0][2] === a.id && a.id !== b.id &&
    !!a.sender && !!a.receiver && a.sender === b.receiver && a.receiver === b.sender, 'HL7_CORRELATION');
  return { accepted: msa[0][1] === 'AA', code: msa[0][1] };
}

const cents = n => Number.isSafeInteger(n) && n >= 0 && n <= 100000000;
// Fictional coordination-of-benefits/remittance ledger, amounts in integer cents.
// Each claim must balance allowed = primary + secondary + member + adjustment.
export function reconcilePayerLedger(claims, remittances) {
  requireInput(boundedArray(claims) && Array.isArray(remittances) && remittances.length <= 1000, 'LEDGER_INPUT');
  const expected = new Map(), actual = new Map();
  for (const c of claims) {
    requireInput(record(c) && syntheticId(c.id) && !expected.has(c.id) && cents(c.allowedCents), 'LEDGER_CLAIM');
    expected.set(c.id,c.allowedCents);
  }
  for (const r of remittances) {
    requireInput(record(r) && syntheticId(r.id) && !actual.has(r.id) &&
      [r.primaryCents,r.secondaryCents,r.memberCents,r.adjustmentCents].every(cents), 'LEDGER_REMITTANCE');
    actual.set(r.id,r.primaryCents+r.secondaryCents+r.memberCents+r.adjustmentCents);
  }
  let missing=0, unexpected=0, unbalanced=0;
  for (const [id, amount] of expected) {
    if (!actual.has(id)) missing++;
    else if (actual.get(id) !== amount) unbalanced++;
  }
  for (const id of actual.keys()) if (!expected.has(id)) unexpected++;
  return { ok:missing+unexpected+unbalanced===0, missing, unexpected, unbalanced };
}

// Pure policy oracle for a fictional portal, not authentication or a production authorization layer.
// Audit output intentionally excludes identifiers, tokens, resource data and free-form input.
export function healthcareAccessDecision(input) {
  requireInput(record(input), 'ACCESS_INPUT');
  const { role, actorMemberId, resourceMemberId, action, assigned } = input;
  const sameMember = syntheticId(actorMemberId) && actorMemberId === resourceMemberId;
  const validResource = syntheticId(resourceMemberId);
  const allow = validResource && (
    (role === 'member' && sameMember && action === 'read-eob') ||
    (role === 'reviewer' && assigned === true && ['read-eob','review-claim'].includes(action)) ||
    (role === 'auditor' && action === 'read-audit')
  );
  return { allowed: allow, audit: { decision: allow ? 'allow' : 'deny', policy: 'synthetic-payer-v1' } };
}

// Explicit fixture crosswalk: FHIR Claim.id, X12 CLM01/CLP01 and ledger id use
// the same synthetic identifier. This is not a general FHIR-to-X12 mapping.
export function reconcileHealthcareExchange({bundle, claim, remittance, claims, remittances}) {
  validateHealthcareBundle(bundle);
  const {matched} = correlateHealthcareTransactions(claim,remittance);
  const transaction = parseHealthcareTransaction(claim);
  requireInput(transaction.type === '837', 'EXCHANGE_CLAIM_TYPE');
  const ediIds = new Set(transaction.body.filter(s=>s[0]==='CLM').map(s=>s[1]));
  const resources = bundle.entry.map(e=>e.resource);
  const claimIds = new Set(resources.filter(r=>r.resourceType==='Claim').map(r=>r.id));
  const eobIds = resources.filter(r=>r.resourceType==='ExplanationOfBenefit').map(r=>r.claim.reference.slice('Claim/'.length));
  const same = (a,b) => a.size === b.size && [...a].every(id=>b.has(id));
  requireInput(same(ediIds,claimIds) && eobIds.length===claimIds.size && same(claimIds,new Set(eobIds)), 'EXCHANGE_RESOURCE_MISMATCH');
  const ledger = reconcilePayerLedger(claims,remittances);
  requireInput(same(claimIds,new Set(claims.map(c=>c.id))), 'EXCHANGE_LEDGER_MISMATCH');
  return { ...ledger, matched };
}
