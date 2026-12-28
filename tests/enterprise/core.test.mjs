import test from 'node:test';
import assert from 'node:assert/strict';
import {reconcile,syntheticMembers,validateFhirSubset,validateTransactionEnvelope,validateCatalog,selectTests,qualityReport,classifyFailure,benchmarkSelection,createRegistry,retry,createEventConsumer,redact,evaluateAnswer} from '../../packages/quality-core/index.mjs';
const catalog=[
  {id:'BVT',requirement:'R0',risk:5,mandatory:true,paths:['demo']},
  {id:'DB',requirement:'R1',risk:4,mandatory:false,paths:['data']},
  {id:'API',requirement:'R2',risk:3,mandatory:false,paths:['api']},
];
test('synthetic data is repeatable, unique, boundary checked',()=>{
  const a=syntheticMembers(100,42);
  assert.deepEqual(a,syntheticMembers(100,42));
  assert.equal(new Set(a.map(x=>x.id)).size,100);
  assert.notDeepEqual(a,syntheticMembers(100,43));
  assert.deepEqual(syntheticMembers(0),[]);
  for(const n of [-1,10001,1.2])assert.throws(()=>syntheticMembers(n));
  assert.throws(()=>syntheticMembers(1,NaN));
});
test('reconciliation detects row, field, surplus and monetary discrepancies',()=>{
  const a=[{id:'a',cents:10,x:1},{id:'b',cents:5}];
  assert.equal(reconcile(a,structuredClone(a),{amount:'cents'}).ok,true);
  const result=reconcile(a,[{id:'a',cents:12,x:1},{id:'c',cents:5}],{amount:'cents'});
  assert.deepEqual(result,{ok:false,missing:['b'],unexpected:['c'],changed:[{id:'a',field:'cents'}],totals:{source:15,target:17}});
  assert.throws(()=>reconcile([a[0],a[0]],[]),/duplicate/);
  assert.throws(()=>reconcile([{id:null}],[]),/Missing/);
  assert.throws(()=>reconcile([{id:'a',cents:1.2}],[],{amount:'cents'}),/integer/);
  assert.equal(reconcile(a,[{id:'a',cents:10,x:2},{id:'b',cents:5}],{fields:['cents']}).ok,true);
  // Missing columns are distinct from present columns whose value is undefined.
  assert.deepEqual(reconcile([{id:'a',x:undefined}],[{id:'a'}]).changed,[{id:'a',field:'x'}]);
  assert.deepEqual(reconcile([{id:'a'}],[{id:'a',x:undefined}]).changed,[{id:'a',field:'x'}]);
  assert.deepEqual(reconcile([{id:'a'}],[{id:'a'}],{fields:['x']}).changed,[{id:'a',field:'x'}]);
  assert.equal(reconcile([{id:'a',x:undefined}],[{id:'a',x:undefined}],{fields:['x']}).ok,true);
  assert.throws(()=>reconcile([{id:'a',x:1}],[{id:'a',x:2}],{fields:[]}),/fields/);
  assert.throws(()=>reconcile(a,a,{fields:'cents'}),/fields/);
  assert.throws(()=>reconcile(a,a,{fields:['cents','cents']}),/fields/);
  assert.throws(()=>reconcile([Object.create({id:'a'})],[]),/key/);
  assert.throws(()=>reconcile([{id:'a',cents:10}],[Object.assign(Object.create({cents:10}),{id:'a'})],{amount:'cents'}),/integer/);
  assert.throws(()=>reconcile([{id:'a',cents:Number.MAX_SAFE_INTEGER},{id:'b',cents:1}],[],{amount:'cents'}),/integer/);
  assert.throws(()=>reconcile([null],[]),/row/);
  assert.throws(()=>reconcile({},[]),/array/);
  assert.throws(()=>reconcile(a,a,{key:''}),/key/);
  assert.throws(()=>reconcile(a,a,{amount:''}),/amount/);
  assert.throws(()=>reconcile(a,a,{fields:Array(1)}),/fields/);
});
test('synthetic FHIR subset validates reference and fields',()=>{
  assert.deepEqual(validateFhirSubset({resourceType:'Coverage',id:'c',status:'active',beneficiary:{reference:'Patient/p'}}),[]);
  assert.deepEqual(validateFhirSubset({resourceType:'Patient'}),['Missing id']);
  assert.deepEqual(validateFhirSubset({resourceType:'NotAResource'}),['Unsupported resourceType']);
  assert.ok(validateFhirSubset({resourceType:'Claim',id:'c',status:'active',patient:{reference:'Bad/p'},insurance:[]}).length===2);
  assert.ok(validateFhirSubset({resourceType:'Bundle',type:'collection',entry:{}}).length===1);
  assert.deepEqual(validateFhirSubset({resourceType:'ExplanationOfBenefit',id:'e',status:'active',patient:{reference:'Patient/p'},outcome:'complete'}),[]);
});
test('synthetic X12 envelope detects invalid count, control, type and nesting',()=>{
  for(const code of ['270','271','276','277','278','834','835','837'])assert.deepEqual(validateTransactionEnvelope('ST*'+code+'*0001~REF*X*Y~SE*3*0001~'),[]);
  assert.equal(validateTransactionEnvelope('ST*999*1~ST*270*2~SE*2*9~').length,4);
  assert.ok(validateTransactionEnvelope('REF*A*B~').includes('Missing transaction envelope'));
});
test('impact planner always includes mandatory tests and fails open on unknown paths',()=>{
  assert.deepEqual(selectTests(catalog,['data/x']),{fallback:false,selected:['BVT','DB'],excluded:['API']});
  for(const paths of [[],['data/x','unknown']])assert.equal(selectTests(catalog,paths).selected.length,3);
  // Ambiguous paths must not result in a partial selection.
  for(const path of ['data/../api/x','data/./x','data//x','data/','data\\x','C:/data/x','/data/x']) {
    assert.deepEqual(selectTests(catalog,[path]),{fallback:true,selected:['BVT','DB','API'],excluded:[]},path);
  }
  assert.throws(()=>selectTests(catalog,[3]));assert.throws(()=>selectTests(catalog,Array(1)));assert.throws(()=>validateCatalog([{...catalog[0],paths:Array(1)}]));assert.throws(()=>validateCatalog([]));
  assert.throws(()=>validateCatalog([...catalog,catalog[0]]));
  for(const path of ['../bad','/data','data//x','data/./x','data\\x','C:/data']) {
    assert.throws(()=>validateCatalog([{...catalog[0],paths:[path]}]));
  }
  assert.equal(selectTests([{...catalog[0],paths:['demo/']}],['demo/x']).fallback,false);
  assert.equal(selectTests(catalog,['data/a..b']).fallback,false);
  assert.equal(selectTests(catalog,['']).fallback,true);
});
test('requirement report gates skipped, missing, failed and duplicate evidence',()=>{
  const good=catalog.map(t=>({id:t.id,status:'passed'}));
  assert.equal(qualityReport(catalog,good).ok,true);
  assert.equal(qualityReport(catalog,good.slice(1)).ok,false);
  for(const status of ['skipped','failed','blocked'])assert.equal(qualityReport(catalog,[{id:'BVT',status}]).ok,false);
  assert.throws(()=>qualityReport(catalog,[...good,good[0]]));
  assert.throws(()=>qualityReport(catalog,[{id:'unknown',status:'passed'}]));
});
test('benchmark exposes missed seeded defects rather than hiding them',()=>{
  assert.deepEqual(benchmarkSelection(catalog,[{changed:['data/x'],failingTests:['DB']},{changed:['api/x'],failingTests:['DB']}]),{cases:2,selected:4,full:6,detected:1,defects:2,recall:.5,reduction:1-4/6});
  assert.throws(()=>benchmarkSelection(catalog,[]));
  assert.throws(()=>benchmarkSelection(catalog,[{changed:[],failingTests:['unknown']}]));
});
test('failure taxonomy never converts failures to passes',()=>{
  assert.equal(classifyFailure({kind:'assertion'}),'product-or-expectation');
  assert.equal(classifyFailure({kind:'infrastructure',message:'device timeout'}),'infrastructure-suspected');
  assert.equal(classifyFailure({kind:'contract'}),'contract-drift');
  assert.equal(classifyFailure({kind:'infrastructure'}),'unclassified');
});
test('plugin adapter registry supports async execution and rejects duplicates',async()=>{
  const r=createRegistry();r.register('api',{run:async context=>context.value});
  assert.equal(await r.run('api',{value:3}),3);
  assert.throws(()=>r.register('api',{run(){}}));
  assert.throws(()=>r.register('bad',{}));
  await assert.rejects(r.run('unknown',{}));
});
test('transient retries are bounded and nontransient errors fail immediately',async()=>{
  const err=Object.assign(Error('503'),{retryable:true});
  assert.equal(await retry(n=>{if(n===1)throw err;return n;}),2);
  await assert.rejects(retry(()=>{throw err},{attempts:2}),/503/);
  await assert.rejects(retry(()=>{throw Error('bad input');}),/bad input/);
  await assert.rejects(retry(()=>1,{attempts:0}));
});
test('event consumer handles concurrent duplicates, order, retries and dead letter',async()=>{
  const applied=[];
  const c=createEventConsumer({maxAttempts:2,apply:async e=>{if(e.entity==='bad')throw Error('fault');applied.push(e.id);}});
  const event={id:'1',entity:'claim',version:1};
  assert.deepEqual(await Promise.all([c.consume(event),c.consume(event)]),['applied','duplicate']);
  assert.equal(await c.consume({...event,id:'3',version:3}),'out-of-order');
  assert.equal(await c.consume({...event,id:'2',version:2}),'applied');
  assert.equal(await c.consume({...event,id:'old'}),'stale');
  const dead={id:'bad',entity:'bad',version:1};
  assert.equal(await c.consume(dead),'retry');assert.equal(await c.consume(dead),'dead-letter');
  assert.equal(await c.consume(dead),'duplicate');
  assert.deepEqual(c.deadLetters,[{id:'bad',entity:'bad',version:1}]);
  assert.deepEqual(applied,['1','2']);
  await assert.rejects(c.consume({}));assert.throws(()=>createEventConsumer({apply:null}));
});
test('privacy redaction is recursive and evaluation checks bad citations and leakage',()=>{
  assert.deepEqual(redact({patientId:'SYN',nested:[{token:'secret',amount:1}],title:'ok'}),{patientId:'[REDACTED]',nested:[{token:'[REDACTED]',amount:1}],title:'ok'});
  const spec={required:['eligible'],forbidden:['secret'],allowedSources:['policy-1']};
  assert.equal(evaluateAnswer({answer:'Eligible',citations:['policy-1']},spec).ok,true);
  assert.equal(evaluateAnswer({answer:'secret',citations:['bad']},spec).ok,false);
  assert.equal(evaluateAnswer({answer:'eligible',citations:[]},spec).ok,false);
  assert.throws(()=>evaluateAnswer({answer:null},spec));
});
