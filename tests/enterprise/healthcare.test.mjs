import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {validateHealthcareBundle,parseHealthcareTransaction,correlateHealthcareTransactions,
  correlateAdtAcknowledgment,reconcilePayerLedger,healthcareAccessDecision,reconcileHealthcareExchange} from '../../packages/quality-core/index.mjs';

const ref = reference => ({reference});
const bundle = () => ({resourceType:'Bundle',type:'collection',entry:[
  {resource:{resourceType:'Patient',id:'TEST-M1'}},
  {resource:{resourceType:'Coverage',id:'TEST-C1',status:'active',beneficiary:ref('Patient/TEST-M1')}},
  {resource:{resourceType:'Claim',id:'TEST-CL1',status:'active',patient:ref('Patient/TEST-M1'),insurance:[{coverage:ref('Coverage/TEST-C1')}]}},
  {resource:{resourceType:'ExplanationOfBenefit',id:'TEST-E1',status:'active',outcome:'complete',patient:ref('Patient/TEST-M1'),
    claim:ref('Claim/TEST-CL1'),insurance:[{coverage:ref('Coverage/TEST-C1')}]}}
]});
const change = (b,i,fields) => Object.assign(b.entry[i].resource,fields);
const edi = (type, ...body) => ['ST*'+type+'*0001',...body,'SE*'+(body.length+2)+'*0001'].join('~')+'~';
const hl7 = (type,id,sender,receiver,...body) =>
  ['MSH|^~\\&|'+sender+'|TEST-FAC|'+receiver+'|TEST-FAC|20270101000000||'+type+'|'+id+'|T|2.5.1',...body].join('\r')+'\r';
const adt = () => hl7('ADT^A01^ADT_A01','TEST-MSG','TEST-EHR','TEST-PAYER','EVN|A01','PID|1||TEST-M1');
const ack = (code='AA',target='TEST-MSG') => hl7('ACK^A01^ACK','TEST-ACK','TEST-PAYER','TEST-EHR','MSA|'+code+'|'+target);
const claims = () => [{id:'TEST-C1',allowedCents:10000},{id:'TEST-C2',allowedCents:0}];
const payment = (id='TEST-C1',primaryCents=6000,secondaryCents=2000,memberCents=1000,adjustmentCents=1000) =>
  ({id,primaryCents,secondaryCents,memberCents,adjustmentCents});
const paid = () => [payment(),payment('TEST-C2',0,0,0,0)];

test('FHIR synthetic collection resolves patient coverage claim and EOB',()=>{
  const b=bundle();
  assert.deepEqual(validateHealthcareBundle(b),{resources:4});
  b.entry.reverse();
  assert.deepEqual(validateHealthcareBundle(b),{resources:4});
  // Explicit second coverage tests set comparison independently of order.
  b.entry.push({resource:{resourceType:'Coverage',id:'TEST-C2',status:'active',beneficiary:ref('Patient/TEST-M1')}});
  for(const item of b.entry.filter(e=>['Claim','ExplanationOfBenefit'].includes(e.resource.resourceType)))
    item.resource.insurance.push({coverage:ref('Coverage/TEST-C2')});
  b.entry.find(e=>e.resource.resourceType==='Claim').resource.insurance.reverse();
  assert.deepEqual(validateHealthcareBundle(b),{resources:5});
});
test('FHIR rejects malformed resources duplicate identities and invalid states',()=>{
  for(const value of [null,{},[],{resourceType:'Bundle',type:'collection',entry:[]},
    {...bundle(),type:'transaction'},{...bundle(),entry:Array(1001).fill({})}])
    assert.throws(()=>validateHealthcareBundle(value),/FHIR_COLLECTION/);
  for(const value of [null,{}, {resourceType:'Observation',id:'TEST-O1'},{resourceType:'Patient',id:'real-id'}]){
    const b=bundle();b.entry[0]={resource:value};assert.throws(()=>validateHealthcareBundle(b),/FHIR_RESOURCE/);
  }
  const duplicate=bundle();duplicate.entry.push(duplicate.entry[0]);
  assert.throws(()=>validateHealthcareBundle(duplicate),/FHIR_DUPLICATE_RESOURCE/);
  const missing=bundle();missing.entry.pop();
  assert.throws(()=>validateHealthcareBundle(missing),/FHIR_MISSING_RESOURCE_TYPE/);
  for(const state of ['wrong',null,undefined]){
    const b=bundle();change(b,1,{status:state});assert.throws(()=>validateHealthcareBundle(b),/FHIR_STATUS/);
  }
  const b=bundle();change(b,3,{outcome:'wrong'});assert.throws(()=>validateHealthcareBundle(b),/FHIR_OUTCOME/);
});
test('FHIR rejects dangling cross patient and mismatched insurance references',()=>{
  for(const reference of ['Patient/TEST-MISSING','https://example.invalid/Patient/TEST-M1','Coverage/TEST-C1',null]){
    const b=bundle();change(b,2,{patient:ref(reference)});assert.throws(()=>validateHealthcareBundle(b),/FHIR_UNRESOLVED_REFERENCE/);
  }
  for(const insurance of [null,[],[null],[{coverage:ref('Coverage/TEST-MISSING')}]]){
    const b=bundle();change(b,2,{insurance});assert.throws(()=>validateHealthcareBundle(b),/FHIR_(INSURANCE|UNRESOLVED_REFERENCE)/);
  }
  const wrong=bundle();wrong.entry.push({resource:{resourceType:'Patient',id:'TEST-M2'}});
  change(wrong,1,{beneficiary:ref('Patient/TEST-M2')});
  assert.throws(()=>validateHealthcareBundle(wrong),/FHIR_PATIENT_MISMATCH/);
  const mismatch=bundle();mismatch.entry.push({resource:{resourceType:'Coverage',id:'TEST-C2',status:'active',beneficiary:ref('Patient/TEST-M1')}});
  change(mismatch,3,{insurance:[{coverage:ref('Coverage/TEST-C2')}]});
  assert.throws(()=>validateHealthcareBundle(mismatch),/FHIR_COVERAGE_MISMATCH/);
  const dup=bundle();dup.entry[2].resource.insurance.push(dup.entry[2].resource.insurance[0]);
  assert.throws(()=>validateHealthcareBundle(dup),/FHIR_DUPLICATE_COVERAGE/);
  const cross=bundle();cross.entry.push({resource:{resourceType:'Patient',id:'TEST-M2'}},
    {resource:{resourceType:'Coverage',id:'TEST-C2',status:'active',beneficiary:ref('Patient/TEST-M2')}});
  change(cross,3,{patient:ref('Patient/TEST-M2'),insurance:[{coverage:ref('Coverage/TEST-C2')}]});
  assert.throws(()=>validateHealthcareBundle(cross),/FHIR_PATIENT_MISMATCH/);
});
test('X12 synthetic transaction fragments cover payer transaction families',()=>{
  for(const type of ['270','271','276','277','278','820','834','835','837']){
    const result=parseHealthcareTransaction(edi(type,'BHT*TEST-HEADER'));
    assert.equal(result.type,type);assert.deepEqual(result.body,[['BHT','TEST-HEADER']]);
  }
});
test('X12 rejects malformed envelopes counts control numbers and nesting',()=>{
  const valid=edi('270','TRN*1*TEST-R1');
  for(const invalid of [null,'',valid.slice(0,-1),valid+'\n',valid.replace('TRN','trn'),valid.replace('270','999'),
    valid.replace('SE*3','SE*4'),valid.replace('SE*3','SE*3x'),valid.replace('SE*3*0001','SE*3*0002'),
    valid.replaceAll('0001','1'),edi('270','ST*270*0002'),edi('270','GS*foo'),valid.replace('TRN',''), 'x'.repeat(100001)+'~'])
    assert.throws(()=>parseHealthcareTransaction(invalid),/EDI_/);
  assert.throws(()=>parseHealthcareTransaction('ST*270*0001~SE*2*0001~'),/EDI_SEGMENTS/);
});
test('X12 eligibility and claim status pair correlation rejects unmatched traces',()=>{
  for(const [a,b] of [['270','271'],['276','277']]){
    const request=edi(a,'TRN*1*TEST-R1'),response=edi(b,'TRN*2*TEST-R1');
    assert.deepEqual(correlateHealthcareTransactions(request,response),{matched:1});
    assert.throws(()=>correlateHealthcareTransactions(request,edi(b,'TRN*2*TEST-R2')),/EDI_CORRELATION_MISMATCH/);
    assert.throws(()=>correlateHealthcareTransactions(request,edi(b,'BHT*TEST-R1')),/EDI_CORRELATION_SEGMENT/);
    assert.throws(()=>correlateHealthcareTransactions(request,edi(b,'TRN*2*TEST-R1','TRN*2*TEST-R1')),/EDI_CORRELATION_SEGMENT/);
    assert.throws(()=>correlateHealthcareTransactions(request,edi(b,'TRN*2*real-id')),/EDI_CORRELATION_ID/);
  }
  assert.throws(()=>correlateHealthcareTransactions(edi('834','TRN*1*TEST-R1'),edi('271','TRN*2*TEST-R1')),/EDI_PAIR/);
  assert.throws(()=>correlateHealthcareTransactions(edi('270','TRN*1*TEST-R1'),edi('277','TRN*2*TEST-R1')),/EDI_PAIR/);
});
test('X12 claims and remittance correlation catches missing surplus and duplicate claims',()=>{
  const claim=edi('837','CLM*TEST-C1','CLM*TEST-C2');
  assert.deepEqual(correlateHealthcareTransactions(claim,edi('835','CLP*TEST-C2','CLP*TEST-C1')),{matched:2});
  for(const response of [edi('835','CLP*TEST-C1'),edi('835','CLP*TEST-C1','CLP*TEST-C2','CLP*TEST-C3'),
    edi('835','CLP*TEST-C1','CLP*TEST-C3')])
    assert.throws(()=>correlateHealthcareTransactions(claim,response),/EDI_CORRELATION_MISMATCH/);
  assert.throws(()=>correlateHealthcareTransactions(claim,edi('835','CLP*TEST-C1','CLP*TEST-C1')),/EDI_CORRELATION_ID/);
});
test('HL7 ADT and ACK distinguish accept error and reject outcomes',()=>{
  for(const code of ['AA','AE','AR'])
    assert.deepEqual(correlateAdtAcknowledgment(adt(),ack(code)),{accepted:code==='AA',code});
});
test('HL7 rejects invalid headers segments and acknowledgment correlation',()=>{
  for(const value of [null,'',adt().slice(0,-1),adt().replaceAll('\r','\n'),adt().replace('2.5.1','2.3'),
    adt().replace('|T|','|P|'),adt().replace('TEST-MSG','real-id'),adt().replace('^~\\&','^'),
    adt()+'MSH|duplicate\r',adt().replace('PID|','pid|')])
    assert.throws(()=>correlateAdtAcknowledgment(value,ack()),/HL7_/);
  assert.throws(()=>correlateAdtAcknowledgment(adt().replace('ADT^A01^ADT_A01','ORM^O01'),ack()),/HL7_TYPE/);
  assert.throws(()=>correlateAdtAcknowledgment(adt().replace('PID|1||TEST-M1','PV1|1'),ack()),/HL7_SEGMENTS/);
  assert.throws(()=>correlateAdtAcknowledgment(adt(),ack('XX')),/HL7_SEGMENTS/);
  assert.throws(()=>correlateAdtAcknowledgment(adt(),ack('AA','TEST-OTHER')),/HL7_CORRELATION/);
  assert.throws(()=>correlateAdtAcknowledgment(adt(),ack().replace('TEST-PAYER','TEST-OTHER')),/HL7_CORRELATION/);
  assert.throws(()=>correlateAdtAcknowledgment(adt(),ack().replace('TEST-ACK','TEST-MSG')),/HL7_CORRELATION/);
});
test('payer ledger detects offsetting financial discrepancies missing and unexpected rows',()=>{
  assert.deepEqual(reconcilePayerLedger(claims(),paid()),{ok:true,missing:0,unexpected:0,unbalanced:0});
  assert.deepEqual(reconcilePayerLedger(claims(),[payment('TEST-C1',5999),payment('TEST-C2',1,0,0,0)]),
    {ok:false,missing:0,unexpected:0,unbalanced:2});
  assert.deepEqual(reconcilePayerLedger(claims(),[payment(),payment('TEST-C3',0,0,0,0)]),
    {ok:false,missing:1,unexpected:1,unbalanced:0});
  assert.equal(reconcilePayerLedger(claims(),[]).missing,2);
  assert.equal(reconcilePayerLedger(claims(),[payment('TEST-C1',100000000)]).unbalanced,1);
});
test('payer ledger rejects duplicate malformed and noninteger amounts',()=>{
  for(const input of [null,[],[null],[{id:'real-id',allowedCents:1}],[{id:'TEST-C1',allowedCents:-1}],
    [claims()[0],claims()[0]]])
    assert.throws(()=>reconcilePayerLedger(input,paid()),/LEDGER_/);
  for(const result of [null,[null],[payment(),payment()], [payment('real-id')], [payment('TEST-C1',-1)],
    [payment('TEST-C1',1.5)],[payment('TEST-C1',NaN)],[payment('TEST-C1',100000001)]])
    assert.throws(()=>reconcilePayerLedger(claims(),result),/LEDGER_/);
});
test('payer ledger reconciles bounded synthetic batches without order dependence',()=>{
  const rows=Array.from({length:1000},(_,i)=>({id:'TEST-C'+i,allowedCents:i}));
  const remittances=rows.map(r=>payment(r.id,r.allowedCents,0,0,0)).reverse();
  assert.equal(reconcilePayerLedger(rows,remittances).ok,true);
  remittances[0].primaryCents--;
  assert.equal(reconcilePayerLedger(rows,remittances).unbalanced,1);
  assert.throws(()=>reconcilePayerLedger([...rows,rows[0]],remittances),/LEDGER_INPUT/);
  assert.throws(()=>reconcilePayerLedger(rows,[...remittances,remittances[0]]),/LEDGER_INPUT/);
});
test('healthcare authorization matrix denies cross member and unassigned access with minimal audit',()=>{
  const base={actorMemberId:'TEST-M1',resourceMemberId:'TEST-M1',assigned:true};
  for(const role of ['member','reviewer','auditor','unknown']){
    for(const action of ['read-eob','review-claim','read-audit','write','export']){
      for(const same of [true,false])for(const assigned of [true,false]){
        const input={...base,role,action,assigned,resourceMemberId:same?'TEST-M1':'TEST-M2',secret:'TEST-SECRET'};
        const expected=(role==='member'&&same&&action==='read-eob')||
          (role==='reviewer'&&assigned&&['read-eob','review-claim'].includes(action))||
          (role==='auditor'&&action==='read-audit');
        const result=healthcareAccessDecision(input);
        assert.deepEqual(result,{allowed:expected,audit:{decision:expected?'allow':'deny',policy:'synthetic-payer-v1'}});
        assert.doesNotMatch(JSON.stringify(result),/TEST-M[12]|TEST-SECRET/);
      }
    }
  }
  assert.equal(healthcareAccessDecision({...base,role:'reviewer',assigned:'true',action:'review-claim'}).allowed,false);
  assert.equal(healthcareAccessDecision({...base,role:'member',actorMemberId:'real-id',resourceMemberId:'real-id',action:'read-eob'}).allowed,false);
  assert.equal(healthcareAccessDecision({}).allowed,false);
  assert.throws(()=>healthcareAccessDecision(null),/ACCESS_INPUT/);
});

const exchange = () => ({bundle:bundle(),claim:edi('837','CLM*TEST-CL1'),
  remittance:edi('835','CLP*TEST-CL1'),claims:[{id:'TEST-CL1',allowedCents:10000}],remittances:[payment('TEST-CL1')]});
test('cross format FHIR X12 and ledger reconciliation rejects disconnected evidence',()=>{
  assert.deepEqual(reconcileHealthcareExchange(exchange()),{ok:true,missing:0,unexpected:0,unbalanced:0,matched:1});
  const wrong=exchange();wrong.claim=edi('837','CLM*TEST-OTHER');wrong.remittance=edi('835','CLP*TEST-OTHER');
  assert.throws(()=>reconcileHealthcareExchange(wrong),/EXCHANGE_RESOURCE_MISMATCH/);
  const wrongType=exchange();wrongType.claim=edi('270','TRN*1*TEST-CL1');wrongType.remittance=edi('271','TRN*2*TEST-CL1');
  assert.throws(()=>reconcileHealthcareExchange(wrongType),/EXCHANGE_CLAIM_TYPE/);
  const duplicated=exchange();duplicated.bundle.entry.push({resource:{...duplicated.bundle.entry[3].resource,id:'TEST-E2'}});
  assert.throws(()=>reconcileHealthcareExchange(duplicated),/EXCHANGE_RESOURCE_MISMATCH/);
  const wrongLedger=exchange();wrongLedger.claims[0].id='TEST-OTHER';wrongLedger.remittances[0].id='TEST-OTHER';
  assert.throws(()=>reconcileHealthcareExchange(wrongLedger),/EXCHANGE_LEDGER_MISMATCH/);
  const badPayment=exchange();badPayment.remittances[0].memberCents--;
  assert.equal(reconcileHealthcareExchange(badPayment).ok,false);
});

// Owned loopback fixture adapter. Only hashes and synthetic message keys are persisted.
test('healthcare exchange HTTP and SQLite exercise durable replay rollback and outbox recovery',async(t)=>{
  const dir=mkdtempSync(join(tmpdir(),'healthcare-exchange-'));
  const file=join(dir,'exchange.sqlite');
  let db=new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys=ON; CREATE TABLE receipt(id TEXT PRIMARY KEY, digest TEXT NOT NULL); CREATE TABLE outbox(id TEXT PRIMARY KEY REFERENCES receipt(id));');
  const counts=()=>[db.prepare('SELECT count(*) n FROM receipt').get().n,db.prepare('SELECT count(*) n FROM outbox').get().n];
  const server=createServer(async(req,res)=>{
    const send=(status,body)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(body));};
    if(req.method!=='POST'||req.url!=='/exchange')return send(404,{code:'NOT_FOUND'});
    if(req.headers.authorization!=='Bearer TEST-INGEST')return send(403,{code:'DENIED'});
    const id=req.headers['idempotency-key'];
    if(typeof id!=='string'||!/^TEST-[A-Z0-9-]+$/.test(id))return send(400,{code:'KEY'});
    if(req.headers['content-type']!=='application/json')return send(415,{code:'MEDIA'});
    const chunks=[];let size=0;
    for await(const chunk of req){
      size+=chunk.length;
      if(size<=65536)chunks.push(chunk);
    }
    if(size>65536)return send(413,{code:'SIZE'});
    const bytes=Buffer.concat(chunks);
    const digest=createHash('sha256').update(bytes).digest('hex');
    const existing=db.prepare('SELECT digest FROM receipt WHERE id=?').get(id);
    if(existing)return existing.digest===digest?send(200,{code:'REPLAY'}):send(409,{code:'CONFLICT'});
    try{
      if(!reconcileHealthcareExchange(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))).ok)return send(422,{code:'UNBALANCED'});
    }catch{return send(422,{code:'INVALID'});}
    db.exec('BEGIN IMMEDIATE');
    try{
      db.prepare('INSERT INTO receipt VALUES (?,?)').run(id,digest);
      db.prepare('INSERT INTO outbox VALUES (?)').run(id);
      db.exec('COMMIT');
      return send(201,{code:'ACCEPTED'});
    }catch{
      db.exec('ROLLBACK');
      return send(503,{code:'RETRY'});
    }
  });
  t.after(async()=>{await new Promise(resolve=>server.close(resolve));db.close();rmSync(dir,{recursive:true,force:true});});
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  const url='http://127.0.0.1:'+server.address().port+'/exchange';
  const post=async(payload=exchange(),id='TEST-EVENT-1',token='TEST-INGEST',media='application/json')=>{
    const response=await fetch(url,{method:'POST',headers:{authorization:'Bearer '+token,'idempotency-key':id,'content-type':media},
      body:typeof payload==='string'?payload:JSON.stringify(payload),signal:AbortSignal.timeout(5000)});
    return {status:response.status,...await response.json()};
  };
  assert.deepEqual(await post(exchange(),'TEST-EVENT-1','TEST-WRONG'),{status:403,code:'DENIED'});
  assert.equal((await post(exchange(),'bad-key')).status,400);
  assert.equal((await post(exchange(),'TEST-EVENT-1','TEST-INGEST','text/plain')).status,415);
  assert.equal((await post('x'.repeat(65537))).status,413);
  assert.equal((await post('{')).status,422);
  const bad=exchange();bad.remittances[0].primaryCents--;
  assert.deepEqual(await post(bad),{status:422,code:'UNBALANCED'});
  assert.deepEqual(counts(),[0,0]);
  db.exec("CREATE TRIGGER fail_outbox BEFORE INSERT ON outbox BEGIN SELECT RAISE(ABORT,'simulated failure'); END;");
  assert.deepEqual(await post(),{status:503,code:'RETRY'});
  assert.deepEqual(counts(),[0,0]);
  db.exec('DROP TRIGGER fail_outbox');
  const concurrent=await Promise.all([post(),post(),post()]);
  assert.deepEqual(concurrent.map(r=>r.status).sort(),[200,200,201]);
  assert.deepEqual(counts(),[1,1]);
  db.close();db=new DatabaseSync(file);db.exec('PRAGMA foreign_keys=ON');
  assert.deepEqual(await post(),{status:200,code:'REPLAY'});
  const changed=exchange();changed.bundle.entry.reverse();
  assert.deepEqual(await post(changed),{status:409,code:'CONFLICT'});
  assert.deepEqual(counts(),[1,1]);
  assert.deepEqual(Object.keys(db.prepare('SELECT * FROM receipt').get()).sort(),['digest','id']);
  assert.match(db.prepare('SELECT digest FROM receipt').get().digest,/^[a-f0-9]{64}$/);
});
