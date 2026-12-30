// Reject ambiguous paths instead of treating them as a known file prefix.
const canonicalPath = path => typeof path === 'string' && path.length > 0 &&
  !/[\\:\u0000-\u001f\u007f]/.test(path) &&
  path.split('/').every(part => part && part !== '.' && part !== '..');
export function validateCatalog(catalog) {
  if(!Array.isArray(catalog)||!catalog.length) throw Error('Catalog must contain tests');
  const ids=new Set();
  for(const t of catalog) {
    if(!t||typeof t.id!=='string'||!t.id||ids.has(t.id)||typeof t.requirement!=='string'||!t.requirement||!Array.isArray(t.paths)||!t.paths.length||Array.from(t.paths).some(p=>typeof p!=='string'||!canonicalPath(p.endsWith('/')?p.slice(0,-1):p))||!Number.isInteger(t.risk)||t.risk<1||t.risk>5||typeof t.mandatory!=='boolean') throw Error('Invalid or duplicate catalog entry');
    ids.add(t.id);
  }
  return catalog;
}
export function selectTests(catalog, changed = []) {
  validateCatalog(catalog);
  if(!Array.isArray(changed)||Array.from(changed).some(p=>typeof p!=='string')) throw Error('Changed paths must be strings');
  const matches=(t,p)=>t.paths.some(prefix=>p===prefix||p.startsWith(prefix.endsWith('/')?prefix:prefix+'/'));
  const fallback=!changed.length||changed.some(p=>!canonicalPath(p)||!catalog.some(t=>matches(t,p)));
  const selected=catalog.filter(t=>fallback||t.mandatory||changed.some(p=>matches(t,p))).sort((a,b)=>b.risk-a.risk||a.id.localeCompare(b.id));
  return {fallback,selected:selected.map(t=>t.id),excluded:catalog.filter(t=>!selected.includes(t)).map(t=>t.id)};
}
export function qualityReport(catalog, outcomes) {
  validateCatalog(catalog);
  const known=new Set(catalog.map(t=>t.id)), seen=new Map();
  for(const o of outcomes) {
    if(!known.has(o.id)||seen.has(o.id)||!['passed','failed','skipped','blocked'].includes(o.status)) throw Error('Invalid or duplicate outcome');
    seen.set(o.id,o.status);
  }
  const requirements=[...new Set(catalog.map(t=>t.requirement))].map(id=>{
    const tests=catalog.filter(t=>t.requirement===id);
    return {id,passed:tests.every(t=>seen.get(t.id)==='passed'),tests:tests.map(t=>({id:t.id,status:seen.get(t.id)??'missing'}))};
  });
  return {ok:requirements.every(r=>r.passed),requirements,passed:[...seen.values()].filter(s=>s==='passed').length,total:catalog.length};
}
export function classifyFailure({kind,message=''}) {
  if(kind==='assertion') return 'product-or-expectation';
  if(kind==='infrastructure'&&/timeout|connection|device|runner/i.test(message)) return 'infrastructure-suspected';
  if(kind==='contract') return 'contract-drift';
  return 'unclassified';
}
export function benchmarkSelection(catalog, cases) {
  if(!cases.length) throw Error('Need benchmark cases');
  let selected=0,full=0,detected=0,defects=0;
  const ids=new Set(catalog.map(t=>t.id));
  for(const c of cases){
    if(!Array.isArray(c.failingTests)||!c.failingTests.length||c.failingTests.some(id=>!ids.has(id))||new Set(c.failingTests).size!==c.failingTests.length) throw Error('Invalid benchmark ground truth');
    const plan=selectTests(catalog,c.changed);
    selected+=plan.selected.length;full+=catalog.length;
    defects+=c.failingTests.length;detected+=c.failingTests.filter(id=>plan.selected.includes(id)).length;
  }
  return {cases:cases.length,selected,full,detected,defects,recall:detected/defects,reduction:1-selected/full};
}
export function createRegistry() {
  const plugins=new Map();
  return {
    register(name,adapter){if(typeof name!=='string'||!name||plugins.has(name)||typeof adapter?.run!=='function')throw Error('Invalid or duplicate adapter');plugins.set(name,adapter);},
    async run(name,context){if(!plugins.has(name))throw Error('Unknown adapter');return plugins.get(name).run(context);}
  };
}
