import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {openDurableOutbox,classifyFhirValidation,runProfileAssurance,assessReleaseEvidence,healthcareScopeDecision,verifyEnterpriseEvidence,qualityReport} from '../../packages/quality-core/index.mjs';

const config={maxAttempts:3,leaseMs:10,baseDelayMs:5};
const sha='a'.repeat(64), event={tenant:'TEST-T1',eventId:'TEST-E1',sha256:sha};
function fixture(t,options=config){
  const dir=mkdtempSync(join(tmpdir(),'uq-outbox-')),file=join(dir,'queue.db');
  const handles=[];
  const open=(o=options)=>{const handle=openDurableOutbox(file,o);handles.push(handle);return handle;};
  t.after(()=>{for(const h of handles)try{h.close();}catch{}rmSync(dir,{recursive:true,force:true});});
  return {file,open};
}
test('durable outbox persists isolated idempotency keys and conflicts',t=>{
  const f=fixture(t),a=f.open();
  assert.deepEqual(a.submit(event,0),{status:'accepted',state:'pending'});
  assert.deepEqual(a.submit(event,1),{status:'replay',state:'pending'});
  assert.deepEqual(a.submit({...event,sha256:'b'.repeat(64)},1),{status:'conflict',state:'pending'});
  assert.equal(a.submit({...event,tenant:'TEST-T2'},2).status,'accepted');
  a.close();
  const b=f.open();
  assert.deepEqual(b.counts(),{pending:2,leased:0,delivered:0,dead:0});
  assert.equal(b.submit(event,4).status,'replay');
});
test('durable outbox leases exclude concurrent connections and reject stale acknowledgments',t=>{
  const f=fixture(t),a=f.open(),b=f.open();
  a.submit(event,0);
  const first=a.claim(0);assert.equal(first.attempt,1);assert.equal(first.leaseUntil,10);
  assert.equal(b.claim(9),null);
  assert.deepEqual(b.complete({...first,token:'wrong'},9),{status:'stale'});
  assert.deepEqual(a.complete(first,10),{status:'stale'});
  const second=b.claim(10);assert.equal(second.attempt,2);assert.notEqual(second.token,first.token);
  assert.deepEqual(a.fail(first,11),{status:'stale'});
  assert.deepEqual(b.complete(second,11),{status:'delivered'});
  assert.deepEqual(a.complete(second,12),{status:'stale'});
  assert.equal(a.submit(event,12).state,'delivered');
  assert.equal(a.claim(100),null);
  assert.deepEqual(b.counts(),{pending:0,leased:0,delivered:1,dead:0});
});
test('durable outbox backs off retries and dead letters exhausted attempts',t=>{
  const f=fixture(t),a=f.open();
  a.submit(event,20);assert.equal(a.claim(19),null);
  assert.deepEqual(a.fail(a.claim(20),21),{status:'pending',due:26});
  assert.equal(a.claim(25),null);
  assert.deepEqual(a.fail(a.claim(26),27),{status:'pending',due:37});
  const last=a.claim(37);assert.equal(last.attempt,3);
  assert.deepEqual(a.fail(last,38),{status:'dead'});
  assert.equal(a.claim(100),null);assert.equal(a.counts().dead,1);
  assert.equal(a.submit(event,101).state,'dead');
});
test('durable outbox recovers expired leases across restart and caps crash attempts',t=>{
  const f=fixture(t,{maxAttempts:1,leaseMs:10,baseDelayMs:5});
  const a=f.open();a.submit(event,0);const first=a.claim(0);a.close();
  const b=f.open();assert.equal(b.claim(9),null);assert.equal(b.claim(10),null);
  assert.equal(b.counts().dead,1);assert.deepEqual(b.complete(first,10),{status:'stale'});
  assert.throws(()=>f.open(config),/OUTBOX_CONFIG_MISMATCH/);
});
test('durable outbox rejects invalid inputs and preserves due ordering',async t=>{
  const index=new URL('../../packages/quality-core/index.mjs',import.meta.url).href;
  const script=`import assert from 'node:assert/strict';
    import {reconcile,openDurableOutbox} from ${JSON.stringify(index)};
    assert.equal(process.getBuiltinModule('node:sqlite'),undefined);
    assert.equal(reconcile([],[]).ok,true);
    assert.throws(()=>openDurableOutbox(':memory:'),/OUTBOX_SQLITE_UNAVAILABLE/);`;
  await promisify(execFile)(process.execPath,['--no-experimental-sqlite','--input-type=module','-e',script],{timeout:10000});
  assert.throws(()=>openDurableOutbox(''),/OUTBOX_PATH/);
  for(const o of [{maxAttempts:0},{leaseMs:0},{baseDelayMs:0},{maxAttempts:11},{leaseMs:1.5}])
    assert.throws(()=>openDurableOutbox(':memory:',o),/OUTBOX_CONFIG/);
  const f=fixture(t),a=f.open();
  for(const e of [{...event,tenant:'real'},{...event,eventId:null},{...event,sha256:'bad'}])
    assert.throws(()=>a.submit(e,0),/OUTBOX_/);
  assert.throws(()=>a.submit(event,-1),/OUTBOX_TIME/);
  assert.throws(()=>a.claim(Infinity),/OUTBOX_TIME/);
  assert.throws(()=>a.complete(null,0),/OUTBOX_LEASE/);
  a.submit({...event,eventId:'TEST-E2'},5);a.submit(event,4);
  assert.equal(a.claim(5).eventId,'TEST-E1');
  assert.equal(a.claim(5).eventId,'TEST-E2');
  assert.equal(a.claim(5),null);
});

const outcome=(...severity)=>({resourceType:'OperationOutcome',issue:severity.map(s=>({severity:s,code:'invalid',diagnostics:'TEST-SENSITIVE'}))});
test('FHIR validate outcome separates invalid resources from unavailable validation',()=>{
  assert.deepEqual(classifyFhirValidation({httpStatus:200,body:outcome('information','warning')}),{verdict:'valid',errors:0,warnings:1});
  assert.deepEqual(classifyFhirValidation({httpStatus:200,body:outcome('fatal','error','warning')}),{verdict:'invalid',errors:2,warnings:1});
  for(const httpStatus of [400,401,403,422,429,500])
    assert.deepEqual(classifyFhirValidation({httpStatus,body:outcome('error')}),{verdict:'blocked',reason:'transport'});
  for(const body of [null,{},outcome(),outcome('success'),{resourceType:'OperationOutcome',issue:[null]},
    {resourceType:'OperationOutcome',issue:[{severity:'error'}]}, {resourceType:'OperationOutcome',issue:Array(1001).fill({})}])
    assert.deepEqual(classifyFhirValidation({httpStatus:200,body}),{verdict:'blocked',reason:'malformed'});
  assert.equal(classifyFhirValidation(null).verdict,'blocked');
  assert.doesNotMatch(JSON.stringify(classifyFhirValidation({httpStatus:200,body:outcome('error')})),/TEST-SENSITIVE/);
});
const cases=[{id:'positive',profile:'payer-r4',expected:'valid',fixture:{type:'positive'}},
  {id:'negative',profile:'payer-r4',expected:'invalid',fixture:{type:'negative'}}];
const adapter={id:'fixture-adapter',async validate({profile,fixture}){return {adapterId:this.id,profile,httpStatus:200,
  body:outcome(fixture.type==='positive'?'information':'error')};}};
const run=(overrides={})=>runProfileAssurance({profiles:['payer-r4'],cases,adapter,...overrides});
test('profile assurance requires positive negative and exact profile binding',async()=>{
  const pass=await run();assert.equal(pass.ok,true);assert.equal(pass.results.length,2);
  assert.deepEqual(pass.results.map(r=>r.status),['passed','passed']);
  const drift=await run({adapter:{...adapter,validate:async()=>({adapterId:adapter.id,profile:'wrong',httpStatus:200,body:outcome('information')})}});
  assert.equal(drift.ok,false);assert.ok(drift.results.every(r=>r.reason==='binding'));
  const wrongValidator=await run({adapter:{...adapter,validate:async({profile})=>({adapterId:'other',profile,httpStatus:200,body:outcome('information')})}});
  assert.ok(wrongValidator.results.every(r=>r.reason==='binding'));
  const falsePass=await run({adapter:{...adapter,validate:async({profile})=>({adapterId:adapter.id,profile,httpStatus:200,body:outcome('information')})}});
  assert.deepEqual(falsePass.results.map(r=>r.status),['passed','failed']);assert.equal(falsePass.ok,false);
});
test('profile assurance rejects incomplete duplicate and malformed fixture catalogs',async()=>{
  for(const profiles of [null,[],['payer-r4','payer-r4'],Array(1),['bad space']])
    await assert.rejects(run({profiles}),/PROFILE_CONFIG/);
  for(const bad of [null,[],Array(1001).fill(cases[0])])await assert.rejects(run({cases:bad}),/PROFILE_CONFIG/);
  for(const bad of [[cases[0]], [cases[1]]])await assert.rejects(run({cases:bad}),/PROFILE_POLARITY/);
  for(const bad of [[cases[0],cases[0]],[cases[0],{...cases[1],profile:'other'}],[cases[0],{...cases[1],expected:'blocked'}],
    [cases[0],{id:'negative',profile:'payer-r4',expected:'invalid'}]])
    await assert.rejects(run({cases:bad}),/PROFILE_CASE/);
  await assert.rejects(run({adapter:{}}),/PROFILE_CONFIG/);
  await assert.rejects(run({timeoutMs:0}),/PROFILE_CONFIG/);
});
test('profile assurance blocks exceptions and timeout without leaking raw diagnostics',async()=>{
  const failure=await run({adapter:{...adapter,validate:async()=>{throw Error('TEST-SENSITIVE');}}});
  assert.equal(failure.ok,false);assert.ok(failure.results.every(r=>r.reason==='adapter-error'));
  assert.doesNotMatch(JSON.stringify(failure),/TEST-SENSITIVE/);
  let aborted=0;
  const slow=await run({timeoutMs:5,adapter:{...adapter,validate:({signal})=>new Promise(resolve=>{
    signal.addEventListener('abort',()=>{aborted++;resolve({});},{once:true});
  })}});
  assert.equal(slow.ok,false);assert.equal(aborted,2);assert.ok(slow.results.every(r=>r.reason==='timeout'));
  const unavailable=await run({adapter:{...adapter,validate:async({profile})=>({adapterId:adapter.id,profile,httpStatus:503,body:outcome('error')})}});
  assert.ok(unavailable.results.every(r=>r.status==='blocked'));
});

const policy={revision:'1'.repeat(40),environment:'sandbox',maxAgeMs:100,required:['functional','privacy']};
const artifact='verified fixture evidence';
const digest=createHash('sha256').update(artifact).digest('hex');
const result=(id,more={})=>({id,revision:policy.revision,environment:policy.environment,observedAt:100,status:'passed',flaky:false,artifact,sha256:digest,...more});
const evidence=()=>[result('functional'),result('privacy')];
test('release gate verifies exact fresh revision environment and artifact digests',()=>{
  assert.equal(assessReleaseEvidence(policy,evidence(),200).ready,true);
  const binary=evidence();binary[0].artifact=Buffer.from(artifact);
  assert.equal(assessReleaseEvidence(policy,binary,100).ready,true);
  for(const [patch,reason] of [[{revision:'2'.repeat(40)},'binding'],[{environment:'production'},'binding'],
    [{observedAt:99},'freshness'],[{observedAt:201},'freshness'],[{observedAt:NaN},'freshness'],
    [{status:'skipped'},'outcome'],[{status:'failed'},'outcome'],[{flaky:true},'outcome'],[{flaky:undefined},'outcome'],
    [{artifact:'tampered'},'digest'],[{artifact:''},'artifact'],[{artifact:{}},'artifact'],[{sha256:'bad'},'artifact'],
    [{artifact:'x'.repeat(10*1024*1024+1)},'artifact']]){
    const actual=assessReleaseEvidence(policy,[result('functional',patch),result('privacy')],200);
    assert.equal(actual.ready,false);assert.equal(actual.results[0].reason,reason);
  }
});
test('release gate fails closed for missing duplicate unknown and sparse policy evidence',()=>{
  for(const list of [[],[result('functional')],[...evidence(),result('functional')],[...evidence(),result('unknown')],[...evidence(),null]])
    assert.equal(assessReleaseEvidence(policy,list,100).ready,false);
  for(const p of [null,{...policy,revision:'bad'},{...policy,environment:null},{...policy,maxAgeMs:0},
    {...policy,required:[]},{...policy,required:['functional','functional']},{...policy,required:Array(1)}])
    assert.throws(()=>assessReleaseEvidence(p,evidence(),100),/RELEASE_POLICY/);
  assert.throws(()=>assessReleaseEvidence(policy,evidence(),-1),/RELEASE_POLICY/);
  assert.throws(()=>assessReleaseEvidence(policy,null,100),/RELEASE_EVIDENCE/);
  assert.throws(()=>assessReleaseEvidence(policy,Array(2001).fill(null),100),/RELEASE_EVIDENCE/);
  assert.doesNotMatch(JSON.stringify(assessReleaseEvidence(policy,evidence(),100)),/verified fixture evidence/);
});
const identityPolicy={issuer:'https://issuer.example.invalid',audience:'test-payer'};
const member={verified:true,issuer:identityPolicy.issuer,audience:identityPolicy.audience,tenant:'TEST-T1',subject:'TEST-M1',
  issuedAt:10,expiresAt:100,role:'member',scopes:['patient.read']};
const request={tenant:'TEST-T1',patient:'TEST-M1',action:'read'};
test('healthcare scope oracle rejects invalid identity expiration tenant scope and ownership',()=>{
  assert.deepEqual(healthcareScopeDecision(identityPolicy,member,request,10),{allowed:true,reason:'policy'});
  for(const p of [null,{...member,verified:false},{...member,issuer:'wrong'},{...member,audience:'wrong'},
    {...member,issuedAt:11},{...member,expiresAt:10},{...member,issuedAt:null},{...member,expiresAt:NaN}])
    assert.deepEqual(healthcareScopeDecision(identityPolicy,p,request,10),{allowed:false,reason:'identity'});
  for(const r of [null,{...request,tenant:'TEST-T2'},{...request,patient:null}])
    assert.equal(healthcareScopeDecision(identityPolicy,member,r,10).reason,'isolation');
  assert.equal(healthcareScopeDecision(identityPolicy,{...member,tenant:null},request,10).reason,'isolation');
  assert.equal(healthcareScopeDecision(identityPolicy,{...member,subject:null},request,10).reason,'isolation');
  assert.equal(healthcareScopeDecision(identityPolicy,member,{...request,patient:'TEST-M2'},10).reason,'relationship');
  assert.equal(healthcareScopeDecision(identityPolicy,member,{...request,action:'export'},10).reason,'scope');
  assert.equal(healthcareScopeDecision(identityPolicy,member,{...request,action:null},10).reason,'scope');
  for(const scopes of [null,['patient.*'],['patient.read',null],Array(1)])
    assert.equal(healthcareScopeDecision(identityPolicy,{...member,scopes},request,10).reason,'scope');
  assert.throws(()=>healthcareScopeDecision({},member,request,10),/SCOPE_POLICY/);
  assert.doesNotMatch(JSON.stringify(healthcareScopeDecision(identityPolicy,member,request,10)),/TEST-M1|TEST-T1/);
});
test('healthcare scope oracle checks assigned provider and reviewer actions independently',()=>{
  for(const [role,action,scope] of [['provider','submit','claim.submit'],['reviewer','review','claim.review']]){
    const p={...member,role,scopes:[scope],assignedPatient:'TEST-M1',subject:'TEST-STAFF'};
    const r={...request,action};
    assert.equal(healthcareScopeDecision(identityPolicy,p,r,50).allowed,true);
    assert.equal(healthcareScopeDecision(identityPolicy,{...p,assignedPatient:'TEST-M2'},r,50).reason,'relationship');
    assert.equal(healthcareScopeDecision(identityPolicy,{...p,role:'member'},r,50).reason,'relationship');
    assert.equal(healthcareScopeDecision(identityPolicy,p,r,100).reason,'identity');
    assert.equal(healthcareScopeDecision(identityPolicy,p,request,50).reason,'scope');
  }
});

test('real SQLite processes contend for one lease and recover abandoned work',async t=>{
  const f=fixture(t),a=f.open();
  a.submit(event,0);
  const url=new URL('../../packages/quality-core/outbox.mjs',import.meta.url).href;
  const script="import {openDurableOutbox} from "+JSON.stringify(url)+"; const db=openDurableOutbox(process.argv[1],"+JSON.stringify(config)+"); console.log(JSON.stringify(db.claim(0))); db.close();";
  const exec=promisify(execFile);
  const calls=await Promise.all([0,1].map(()=>exec(process.execPath,['--input-type=module','-e',script,f.file],{timeout:10000})));
  const values=calls.map(r=>JSON.parse(r.stdout));
  assert.equal(values.filter(Boolean).length,1);
  const abandoned=values.find(Boolean);
  assert.equal(a.claim(9),null);
  const retry=a.claim(10);assert.equal(retry.attempt,2);
  assert.deepEqual(a.complete(abandoned,11),{status:'stale'});
  assert.equal(a.complete(retry,11).status,'delivered');
});
test('real loopback FHIR validate transport returns invalid outcomes and blocks outages',async t=>{
  let observed=0;
  const server=createServer(async(req,res)=>{
    let body='';for await(const chunk of req)body+=chunk;
    const url=new URL(req.url,'http://127.0.0.1');
    observed++;
    if(req.method!=='POST'||url.pathname!=='/Patient/$validate'||url.searchParams.get('profile')!=='http://example.invalid/StructureDefinition/test-payer'){
      res.writeHead(400);res.end();return;
    }
    const input=JSON.parse(body);
    if(input.type==='outage'){res.writeHead(503);res.end();return;}
    res.writeHead(200,{'Content-Type':'application/fhir+json'});
    res.end(JSON.stringify(outcome(input.type==='positive'?'information':'error')));
  });
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  const url='http://127.0.0.1:'+server.address().port+'/Patient/$validate?profile='+encodeURIComponent('http://example.invalid/StructureDefinition/test-payer');
  const httpAdapter={id:'local-http',async validate({profile,fixture,signal}){
    const response=await fetch(url,{method:'POST',signal,headers:{'Content-Type':'application/fhir+json'},body:JSON.stringify(fixture)});
    return {adapterId:this.id,profile,httpStatus:response.status,body:response.ok?await response.json():null};
  }};
  assert.equal((await run({adapter:httpAdapter})).ok,true);
  const blocked=await run({adapter:httpAdapter,cases:[cases[0],{...cases[1],fixture:{type:'outage'}}]});
  assert.equal(blocked.ok,false);assert.equal(blocked.results[1].reason,'transport');
  assert.equal(observed,4);
});
test('enterprise evidence gate independently reconstructs the catalog and run binding',()=>{
  const catalog=[{id:'a',title:'a',requirement:'req',paths:['src'],risk:5,mandatory:true}];
  const context={revision:policy.revision,environment:'sandbox',runId:'RUN-1'};
  const original={...qualityReport(catalog,[{id:'a',status:'passed'}]),runnerPassed:true,unexpected:[],context,observedAt:100};
  const inputs=(report=original,extra={})=>{
    const reportText=JSON.stringify(report);
    const manifest={id:'enterprise',revision:context.revision,environment:context.environment,runId:context.runId,
      observedAt:100,status:'passed',flaky:false,sha256:createHash('sha256').update(reportText).digest('hex')};
    return {catalog,reportText,manifest,context,now:101,...extra};
  };
  assert.equal(verifyEnterpriseEvidence(inputs()),true);
  for(const report of [{...original,ok:false},{...original,runnerPassed:false},{...original,unexpected:['unknown']},
    {...original,passed:0},{...original,total:2},{...original,requirements:[]},
    {...original,requirements:[{...original.requirements[0],tests:[{id:'a',status:'failed'}]}]},
    {...original,context:{...context,runId:'RUN-2'}},{...original,observedAt:99},
    {...original,requirements:[{...original.requirements[0],passed:false}]}])
    assert.equal(verifyEnterpriseEvidence(inputs(report)),false);
  for(const extra of [{context:null},{manifest:null},{reportText:123},{reportText:'{'},{reportText:'x'.repeat(10*1024*1024+1)},
    {context:{...context,runId:'RUN-2'}},{now:700101},{reportText:JSON.stringify(original,null,2)}])
    assert.equal(verifyEnterpriseEvidence(inputs(original,extra)),false);
});
