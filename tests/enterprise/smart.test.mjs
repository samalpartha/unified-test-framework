import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign} from 'node:crypto';
import {createServer} from 'node:http';
import {createSyntheticSmartGate,assessSyntheticPatientSearch} from '../../packages/quality-core/smart.mjs';

const pair=generateKeyPairSync('rsa',{modulusLength:2048});
const rotated=generateKeyPairSync('rsa',{modulusLength:2048});
const weak=generateKeyPairSync('rsa',{modulusLength:1024});
const ec=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
const policy={issuer:'https://issuer.invalid',audience:'https://fhir.invalid/r4',clientId:'TEST-client',
  maxLifetimeSeconds:300,keys:[{kid:'TEST-key1',key:pair.publicKey,activeFrom:100,activeUntil:500},
  {kid:'TEST-key2',key:rotated.publicKey,activeFrom:400,activeUntil:900}],revokedIds:['TEST-revoked']};
const claims={iss:policy.issuer,aud:policy.audience,client_id:policy.clientId,sub:'TEST-user',
  tenant:'TEST-tenant',patient:'TEST-patient',iat:200,nbf:200,exp:300,jti:'TEST-token',
  scope:'patient/Patient.r patient/Observation.rs patient/Condition.s'};
const header={alg:'RS256',typ:'at+jwt',kid:'TEST-key1'};
const request={tenant:claims.tenant,patient:claims.patient,resource:'Observation',action:'read'};
const pack=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
function rawToken(h,c,key=pair.privateKey){
  const body=h+'.'+c;
  return body+'.'+sign('sha256',Buffer.from(body),key).toString('base64url');
}
const token=(c={},h={},key=pair.privateKey)=>rawToken(pack({...header,...h}),pack({...claims,...c}),key);
const gate=createSyntheticSmartGate(policy);
const allowed={allowed:true,status:200,reason:'policy'};
function denied(result,reason,status=401){assert.deepEqual(result,{allowed:false,status,reason});}

test('synthetic SMART policy rejects untrusted identifiers weak and private keys and malformed rotation',()=>{
  for(const changes of [null,{issuer:'https://real.example'},{audience:'http://fhir.invalid'},{clientId:'real'},
    {keys:[]},{keys:Array(21).fill(policy.keys[0])},{keys:null},{maxLifetimeSeconds:0},{maxLifetimeSeconds:3601},
    {maxLifetimeSeconds:1.5},{revokedIds:null},{revokedIds:Array(10001).fill('TEST-x')}])
    assert.throws(()=>createSyntheticSmartGate(changes===null?null:{...policy,...changes}),/SMART_POLICY/);
  for(const changes of [null,{kid:'real'},{key:pair.privateKey},{key:weak.publicKey},{key:ec.publicKey},
    {key:'public'},{activeFrom:-1},{activeUntil:99},{activeUntil:100},{activeUntil:1.2}])
    assert.throws(()=>createSyntheticSmartGate({...policy,keys:[changes===null?null:{...policy.keys[0],...changes}]}),/SMART_KEY/);
  assert.throws(()=>createSyntheticSmartGate({...policy,keys:[policy.keys[0],policy.keys[0]]}),/SMART_KEY/);
  for(const revokedIds of [['real'],['TEST-x','TEST-x'],Array(1)])
    assert.throws(()=>createSyntheticSmartGate({...policy,revokedIds}),/SMART_REVOCATION/);
});
test('signed synthetic SMART access token grants exact patient resource read and search scopes',()=>{
  assert.deepEqual(gate(token(),request,200),allowed);
  assert.deepEqual(gate(token(),{...request,action:'search'},299),allowed);
  assert.deepEqual(gate(token(),{...request,resource:'Patient'},250),allowed);
  assert.deepEqual(gate(token(),{...request,resource:'Condition',action:'search'},250),allowed);
  assert.deepEqual(gate(token({scope:'patient/Patient.rs'}),{...request,resource:'Patient',action:'search'},250),allowed);
  assert.deepEqual(gate(token({scope:'patient/Observation.s'}),{...request,action:'search'},250),allowed);
  assert.deepEqual(gate(token({scope:'patient/Condition.r'}),{...request,resource:'Condition'},250),allowed);
  assert.deepEqual(gate(token({scope:'patient/Condition.rs'}),{...request,resource:'Condition'},250),allowed);
  denied(gate(token(),{...request,resource:'Patient',action:'search'},250),'scope',403);
  denied(gate(token(),{...request,resource:'Condition'},250),'scope',403);
});
test('synthetic SMART rejects malformed and noncanonical token encodings without echoing input',()=>{
  for(const t of [null,{},'a'.repeat(8193),'a.b','a.b.c.d'])denied(gate(t,request,250),'token');
  const h=pack(header),c=pack(claims);
  for(const t of ['!.b.c',h+'=.'+c+'.a',h+'.'+c+'.a',pack([])+'.'+c+'.AA',
    h+'.'+Buffer.from('{').toString('base64url')+'.AA',
    h+'.'+Buffer.from([255]).toString('base64url')+'.AA',
    rawToken(h,Buffer.from('{ '+JSON.stringify(claims).slice(1)).toString('base64url')),
    rawToken(h,Buffer.from(JSON.stringify(claims).replace('"sub":','"sub":"TEST-other","sub":')).toString('base64url'))])
    denied(gate(t,request,250),'encoding');
  assert.throws(()=>gate(token(),request,-1),/SMART_TIME/);
});
test('synthetic SMART rejects algorithm substitution unknown key and altered signatures',()=>{
  for(const h of [{alg:'none'},{alg:'HS256'},{typ:'JWT'},{kid:'real'},{jku:'https://attacker.invalid'}])
    denied(gate(token({},h),request,250),'header');
  denied(gate(token({},{kid:'TEST-unknown'}),request,250),'key');
  denied(gate(token({}, {},rotated.privateKey),request,250),'signature');
  const parts=token().split('.');
  parts[1]=pack({...claims,patient:'TEST-other'});
  denied(gate(parts.join('.'),request,250),'signature');
  denied(gate(token(),request,99),'key');
  denied(gate(token(),request,500),'key');
});
test('synthetic SMART enforces signed issuer audience client and synthetic identity binding',()=>{
  for(const c of [{iss:'https://wrong.invalid'},{aud:'https://wrong.invalid'},{aud:[policy.audience]},
    {client_id:'TEST-other'},{sub:'real'},{tenant:null},{patient:'real'},{jti:'real'},
    {unexpected:true},{scope:undefined}])
    denied(gate(token(c),request,250),'claims');
});
test('synthetic SMART blocks expired not-yet-active excessive and revoked token lifetimes',()=>{
  for(const c of [{iat:251},{nbf:251},{exp:250},{exp:190,nbf:190,iat:190},
    {iat:100,exp:401},{iat:99,nbf:200,exp:300},{iat:201,nbf:200},{exp:300.5}])
    denied(gate(token(c),request,250),'lifecycle');
  denied(gate(token({jti:'TEST-revoked'}),request,250),'revoked');
  denied(gate(token(),request,300),'lifecycle');
});
test('synthetic SMART enforces key rotation overlap retirement and policy snapshot',()=>{
  const old=token({iat:410,nbf:410,exp:600});
  const next=token({iat:410,nbf:410,exp:600},{kid:'TEST-key2'},rotated.privateKey);
  denied(gate(next,request,399),'key');
  assert.deepEqual(gate(old,request,410),allowed);
  assert.deepEqual(gate(next,request,410),allowed);
  denied(gate(old,request,500),'key');
  assert.deepEqual(gate(next,request,500),allowed);
  const copy={...policy,keys:policy.keys.map(x=>({...x})),revokedIds:[...policy.revokedIds]};
  const snapshot=createSyntheticSmartGate(copy);
  copy.keys[0].activeUntil=200;copy.revokedIds.push('TEST-token');copy.issuer='https://wrong.invalid';
  assert.deepEqual(snapshot(token(),request,250),allowed);
});
test('synthetic SMART rejects unsupported wildcard scopes and cross tenant or patient requests',()=>{
  for(const scope of [null,'','patient/*.rs','user/Observation.rs','patient/Observation.cruds',
    'patient/Observation.r patient/Observation.r','patient/Observation.r  patient/Patient.r','x'.repeat(513)])
    denied(gate(token({scope}),request,250),'scope-format');
  for(const r of [null,{...request,tenant:'real'},{...request,patient:'real'},
    {...request,resource:'Encounter'},{...request,action:'write'}])
    denied(gate(token(),r,250),'target',403);
  for(const r of [{...request,tenant:'TEST-other'},{...request,patient:'TEST-other'}])
    denied(gate(token(),r,250),'isolation',403);
});
const expected={patient:claims.patient,resource:'Observation'};
const entry=(id='TEST-obs',subject='Patient/'+claims.patient)=>({search:{mode:'match'},
  resource:{resourceType:'Observation',id,subject:{reference:subject}}});
const bundle=(entries=[entry()])=>({resourceType:'Bundle',type:'searchset',total:entries.length,entry:entries});
test('patient search oracle accepts complete isolated searchsets including zero matches',()=>{
  assert.deepEqual(assessSyntheticPatientSearch(bundle(),expected),{ok:true,count:1});
  assert.deepEqual(assessSyntheticPatientSearch(bundle([]),expected),{ok:true,count:0});
  assert.deepEqual(assessSyntheticPatientSearch({...bundle([]),entry:undefined},expected),{ok:true,count:0});
  assert.deepEqual(assessSyntheticPatientSearch({...bundle(),link:[{relation:'self',url:'https://fhir.invalid'}]},expected),{ok:true,count:1});
  const patient={search:{mode:'match'},resource:{resourceType:'Patient',id:claims.patient}};
  assert.deepEqual(assessSyntheticPatientSearch(bundle([patient]),{...expected,resource:'Patient'}),{ok:true,count:1});
});
test('patient search oracle blocks malformed incomplete and paginated evidence',()=>{
  for(const c of [undefined,null,{...expected,patient:'real'},{...expected,resource:'Encounter'}])
    assert.deepEqual(assessSyntheticPatientSearch(bundle(),c),{ok:false,reason:'config'});
  for(const b of [null,{...bundle(),resourceType:'Patient'},{...bundle(),type:'collection'},
    {...bundle(),total:-1},{...bundle(),total:1001},{...bundle(),total:1.5},{...bundle(),entry:null}])
    assert.deepEqual(assessSyntheticPatientSearch(b,expected),{ok:false,reason:'bundle'});
  assert.deepEqual(assessSyntheticPatientSearch({...bundle(),total:2},expected),{ok:false,reason:'count'});
  for(const link of [null,[{relation:'next',url:'https://fhir.invalid/page2'}],[null],Array(1),[{relation:'self',url:null}]])
    assert.deepEqual(assessSyntheticPatientSearch({...bundle(),link},expected),{ok:false,reason:'pagination'});
});
test('patient search oracle rejects duplicate identities malformed entries and cross patient resources',()=>{
  for(const e of [null,{}, {...entry(),search:{mode:'include'}},{...entry(),search:null},
    {...entry(),resource:null},{...entry(),resource:{...entry().resource,resourceType:'Condition'}},
    {...entry(),resource:{...entry().resource,id:'real'}}])
    assert.deepEqual(assessSyntheticPatientSearch(bundle([e]),expected),{ok:false,reason:'entry'});
  assert.deepEqual(assessSyntheticPatientSearch(bundle([entry(),entry()]),expected),{ok:false,reason:'duplicate'});
  for(const e of [entry('TEST-obs','Patient/TEST-other'),entry('TEST-obs','https://fhir.invalid/Patient/'+claims.patient),
    {...entry(),resource:{...entry().resource,subject:null}}])
    assert.deepEqual(assessSyntheticPatientSearch(bundle([e]),expected),{ok:false,reason:'isolation'});
  const patient={search:{mode:'match'},resource:{resourceType:'Patient',id:'TEST-other'}};
  assert.deepEqual(assessSyntheticPatientSearch(bundle([patient]),{...expected,resource:'Patient'}),{ok:false,reason:'isolation'});
});
test('owned loopback FHIR route separates authentication failure authorization denial and safe response',async t=>{
  const server=createServer((req,res)=>{
    const parsed=/^\/TEST-tenant\/Patient\/(TEST-[A-Za-z0-9.-]+)\/Observation$/.exec(req.url??'');
    const result=gate(req.headers.authorization?.startsWith('Bearer ')?req.headers.authorization.slice(7):null,
      parsed?{...request,patient:parsed[1],action:'search'}:null,250);
    res.statusCode=result.status;res.setHeader('Content-Type','application/fhir+json');
    if(result.status===401)res.setHeader('WWW-Authenticate','Bearer');
    res.end(JSON.stringify(result.allowed?bundle():{resourceType:'OperationOutcome',issue:[{severity:'error',code:'forbidden'}]}));
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>{server.closeAllConnections();server.close(resolve);}));
  const base='http://127.0.0.1:'+server.address().port+'/TEST-tenant/Patient/';
  const run=(patient,t)=>fetch(base+patient+'/Observation',t?{headers:{Authorization:'Bearer '+t}}:{});
  const result=await run(claims.patient,token());
  assert.equal(result.status,200);assert.deepEqual(assessSyntheticPatientSearch(await result.json(),expected),{ok:true,count:1});
  for(const [patient,t,status] of [[claims.patient,null,401],[claims.patient,token({exp:240}),401],
    ['TEST-other',token(),403],[claims.patient,token({scope:'patient/Observation.r'}),403]]){
    const res=await run(patient,t);assert.equal(res.status,status);
    if(status===401)assert.equal(res.headers.get('www-authenticate'),'Bearer');
    const body=await res.text();assert.equal(JSON.parse(body).resourceType,'OperationOutcome');
    assert.equal(body.includes('TEST-'),false);assert.equal(body.includes(t??'not-a-token'),false);
  }
});
