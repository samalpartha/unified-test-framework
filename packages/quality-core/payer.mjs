// Synthetic reference rules for testing only. Not real benefit or clinical decisions.
export function adjudicateExample({allowedCents,deductibleRemainingCents,coinsuranceBps,outOfPocketRemainingCents}){
  for(const n of [allowedCents,deductibleRemainingCents,coinsuranceBps,outOfPocketRemainingCents])if(!Number.isSafeInteger(n)||n<0||n>100000000)throw Error('Invalid synthetic benefit amount');
  if(coinsuranceBps>10000)throw Error('Invalid basis points');
  const deductible=Math.min(allowedCents,deductibleRemainingCents);
  const coinsurance=Math.floor(((allowedCents-deductible)*coinsuranceBps+5000)/10000);
  const memberCents=Math.min(outOfPocketRemainingCents,deductible+coinsurance);
  return {memberCents,planCents:allowedCents-memberCents};
}
export function appealTransition(current,next){
  const allowed={submitted:['review'],review:['upheld','overturned'],upheld:[],overturned:[]};
  if(!Object.hasOwn(allowed,current)||!allowed[current].includes(next))throw Error('Invalid synthetic appeal transition');
  return next;
}
export function validateEnrollment(records){
  const errors=[],events=new Set(),periods=new Map();
  const validDate=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&!Number.isNaN(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
  for(const r of records){
    if(!r.id||events.has(r.id)){errors.push('Duplicate or missing enrollment identifier');continue;}
    events.add(r.id);
    if(!r.member||!r.plan||!validDate(r.start)||!validDate(r.end)||r.start>r.end){errors.push('Invalid enrollment period');continue;}
    const key=JSON.stringify([r.member,r.plan]),seen=periods.get(key)??[];
    if(seen.some(p=>r.start<=p.end&&r.end>=p.start))errors.push('Overlapping enrollment');
    seen.push(r);periods.set(key,seen);
  }
  return errors;
}
export function pharmacyExample({daysSupply,formularyTier,authorization}){
  if(!Number.isInteger(daysSupply)||daysSupply<1||daysSupply>90||![1,2,3].includes(formularyTier)||typeof authorization!=='boolean')throw Error('Invalid synthetic pharmacy request');
  return formularyTier===3&&!authorization?'authorization-required':'accepted';
}
