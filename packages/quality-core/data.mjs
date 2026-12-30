import { isDeepStrictEqual } from 'node:util';

export function reconcile(source, target, { key = 'id', fields, amount } = {}) {
  if (typeof key !== 'string' || !key) throw Error('Invalid reconciliation key');
  if (fields !== undefined && (!Array.isArray(fields) || !fields.length ||
      Array.from(fields).some(field => typeof field !== 'string' || !field) ||
      new Set(fields).size !== fields.length)) throw Error('Invalid reconciliation fields');
  if (amount !== undefined && (typeof amount !== 'string' || !amount)) throw Error('Invalid amount field');
  const index = rows => {
    if (!Array.isArray(rows)) throw Error('Reconciliation input must be an array');
    const map = new Map();
    for (const row of rows) {
      if (!row || typeof row !== 'object' || Array.isArray(row)) throw Error('Invalid reconciliation row');
      if (!Object.hasOwn(row,key)) throw Error('Missing or duplicate reconciliation key');
      const id = row[key];
      if (id == null || id === '' || map.has(id)) throw Error('Missing or duplicate reconciliation key');
      map.set(id, row);
    }
    return map;
  };
  const a = index(source), b = index(target);
  const missing = [], unexpected = [], changed = [];
  for (const [id, expected] of a) {
    if (!b.has(id)) { missing.push(id); continue; }
    const actual = b.get(id);
    for (const field of fields ?? [...new Set([...Object.keys(expected), ...Object.keys(actual)])]) {
      // An explicitly requested field must exist on both rows, even when both values
      // would otherwise read as undefined. Inherited data is not row evidence.
      if (!Object.hasOwn(expected,field) || !Object.hasOwn(actual,field) ||
          !isDeepStrictEqual(expected[field], actual[field])) changed.push({id, field});
    }
  }
  for (const id of b.keys()) if (!a.has(id)) unexpected.push(id);
  const sum = rows => rows.reduce((n,r) => {
    if (!Object.hasOwn(r,amount) || !Number.isSafeInteger(r[amount]) || !Number.isSafeInteger(n+r[amount])) throw Error('Amounts must be safe integer minor units');
    return n+r[amount];
  },0);
  const totals = amount ? {source:sum(source), target:sum(target)} : undefined;
  return {ok:!missing.length&&!unexpected.length&&!changed.length&&(!totals||totals.source===totals.target),missing,unexpected,changed,totals};
}

export function syntheticMembers(count, seed = 1) {
  if (!Number.isInteger(count)||count<0||count>10000||!Number.isSafeInteger(seed)) throw Error('Invalid synthetic dataset parameters');
  let n = seed >>> 0;
  return Array.from({length:count},(_,i)=>{
    n=(Math.imul(1664525,n)+1013904223)>>>0;
    return {id:'SYN-'+(i+1),plan:['HMO','PPO','EPO'][n%3],active:n%5!==0,allowedCents:1000+n%100000};
  });
}

export function validateFhirSubset(resource) {
  const errors=[];
  const required = {Patient:['id'],Coverage:['id','status','beneficiary'],Claim:['id','status','patient','insurance'],ExplanationOfBenefit:['id','status','patient','outcome'],Bundle:['type','entry']};
  const type=resource?.resourceType;
  if (!Object.hasOwn(required,type)) return ['Unsupported resourceType'];
  for(const key of required[type]) if(resource[key]==null||resource[key]==='') errors.push('Missing '+key);
  for(const key of ['patient','beneficiary']) if(resource[key]&&!/^Patient\/[A-Za-z0-9.-]{1,64}$/.test(resource[key].reference??'')) errors.push('Invalid '+key+' reference');
  if(type==='Bundle'&&resource.entry!=null&&!Array.isArray(resource.entry)) errors.push('Bundle entry must be an array');
  if(type==='Claim'&&resource.insurance!=null&&(!Array.isArray(resource.insurance)||!resource.insurance.length)) errors.push('Claim insurance must be a nonempty array');
  return errors;
}

// Narrow synthetic transaction-set envelope check, not an X12 implementation guide validator.
export function validateTransactionEnvelope(text) {
  const segments=text.trim().split('~').map(s=>s.trim()).filter(Boolean).map(s=>s.split('*'));
  const first=segments[0],last=segments.at(-1);
  const errors=[];
  if(first?.[0]!=='ST'||last?.[0]!=='SE') errors.push('Missing transaction envelope');
  if(!['270','271','276','277','278','834','835','837'].includes(first?.[1])) errors.push('Unsupported transaction type');
  if(!first?.[2]||first[2]!==last?.[2]) errors.push('Control numbers differ');
  if(!/^\d+$/.test(last?.[1]??'')||Number(last[1])!==segments.length) errors.push('Segment count differs');
  if(segments.slice(1,-1).some(s=>['ST','SE'].includes(s[0]))) errors.push('Nested envelope');
  return errors;
}
