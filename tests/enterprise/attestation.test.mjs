import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,generateKeyPairSync,sign} from 'node:crypto';
import {releaseAttestationBytes,verifyReleaseAttestation} from '../../packages/quality-core/attestation.mjs';

const qa=generateKeyPairSync('ed25519'), security=generateKeyPairSync('ed25519');
const rsa=generateKeyPairSync('rsa',{modulusLength:2048});
const revision='a'.repeat(40),environment='synthetic-ci',runId='TEST-run:1',now=1000;
const artifacts=[{id:'enterprise',artifact:'enterprise-report'},{id:'security',artifact:Buffer.from('security-report')}];
const sha=x=>createHash('sha256').update(x).digest('hex');
const manifest={version:1,revision,environment,runId,observedAt:950,
  gates:artifacts.map(a=>({id:a.id,status:'passed',flaky:false,sha256:sha(a.artifact)}))};
const policy={revision,environment,runId,maxAgeMs:100,required:['enterprise','security'],
  signers:[{id:'qa',key:qa.publicKey,activeFrom:900,activeUntil:1100},
    {id:'security',key:security.publicKey,activeFrom:900,activeUntil:1100}]};
const signatures=(m=manifest)=>[qa,security].map((key,i)=>({id:policy.signers[i].id,
  signature:sign(null,releaseAttestationBytes(m,policy.signers[i].id),key.privateKey).toString('base64url')}));
const check=(m=manifest,s=signatures(m),a=artifacts,p=policy,n=now)=>verifyReleaseAttestation(p,m,s,a,n);
const blocked=(x,reason)=>assert.deepEqual(x,{ready:false,reason});
const ready={ready:true,reason:'verified',signerCount:2,gateCount:2};

test('release attestation verifies independent signatures and exact artifact digests',()=>{
  assert.deepEqual(check(),ready);
  const reversed={...manifest,gates:[...manifest.gates].reverse()};
  assert.deepEqual(check(reversed,signatures(),[...artifacts].reverse()),ready);
  assert.deepEqual(check(manifest,[...signatures()].reverse()),ready);
  assert.notDeepEqual(releaseAttestationBytes(manifest,'qa'),releaseAttestationBytes(manifest,'security'));
});
test('release attestation rejects malformed policy and duplicate or invalid public signer keys',()=>{
  for(const p of [null,{revision:'bad'},{environment:'bad space'},{runId:null},{maxAgeMs:0},{maxAgeMs:1.2},
    {required:null},{required:[]},{required:Array(1001).fill('x')},{required:['enterprise','enterprise']},
    {required:Array(1)},{signers:null},{signers:[policy.signers[0]]},{signers:Array(21).fill(policy.signers[0])}])
    assert.throws(()=>check(manifest,signatures(),artifacts,p===null?null:{...policy,...p}),/ATTESTATION_POLICY/);
  assert.throws(()=>check(manifest,signatures(),artifacts,policy,-1),/ATTESTATION_POLICY/);
  for(const s of [null,{id:'bad id'},{id:'qa'},{key:'invalid'},{key:security.privateKey},{key:rsa.publicKey},
    {key:qa.publicKey},{activeFrom:-1},{activeUntil:900},{activeUntil:1.5}])
    assert.throws(()=>check(manifest,signatures(),artifacts,{...policy,signers:[policy.signers[0],s===null?null:{...policy.signers[1],...s}]}),/ATTESTATION_SIGNER/);
});
test('release attestation rejects invalid and ambiguous manifest structures',()=>{
  const sig=signatures();
  for(const change of [null,{version:2},{revision:'bad'},{environment:'bad space'},{runId:null},{observedAt:1.1},
    {unknown:true},{gates:null},{gates:[]},{gates:Array(1001).fill(manifest.gates[0])}])
    blocked(check(change===null?null:{...manifest,...change},sig),'manifest');
  for(const g of [null,{id:'bad id'},{id:'security'},{status:'unknown'},{flaky:'false'},{sha256:'bad'},{extra:true}])
    blocked(check({...manifest,gates:[manifest.gates[1],g===null?null:{...manifest.gates[0],...g}]},sig),'manifest');
  assert.throws(()=>releaseAttestationBytes(manifest,null),/ATTESTATION_FORMAT/);
});
test('release attestation blocks replays against wrong revision environment run and freshness',()=>{
  for(const changes of [{revision:'b'.repeat(40)},{environment:'other-ci'},{runId:'TEST-run:2'}]){
    const m={...manifest,...changes};blocked(check(m),'binding');
  }
  for(const observedAt of [899,1001]){const m={...manifest,observedAt};blocked(check(m),'freshness');}
  assert.deepEqual(check({...manifest,observedAt:900}),ready);
});
test('release attestation blocks missing duplicate unexpected malformed and forged signatures',()=>{
  const sig=signatures();
  for(const s of [null,[],[sig[0]],[sig[0],sig[0]],[sig[0],{...sig[1],id:'unknown'}],
    [sig[0],null],[sig[0],{...sig[1],extra:true}],[sig[0],{...sig[1],signature:null}],
    [sig[0],{...sig[1],signature:'!'.repeat(86)}],[sig[0],{...sig[1],signature:'A'.repeat(85)+'B'}]])
    blocked(check(manifest,s),'signatures');
  blocked(check(manifest,[sig[0],{...sig[1],signature:sig[0].signature}]),'signature');
  blocked(check(manifest,[{...sig[0],signature:Buffer.alloc(64).toString('base64url')},sig[1]]),'signature');
  blocked(check({...manifest,observedAt:951},sig),'signature');
  blocked(check({...manifest,gates:manifest.gates.map(g=>({...g,sha256:'f'.repeat(64)}))},sig),'signature');
});
test('release attestation enforces signer activation and retirement at sign-off and review',()=>{
  for(const [activeFrom,activeUntil,n] of [[951,1100,1000],[900,950,950],[900,1000,1000]]){
    const p={...policy,signers:[policy.signers[0],{...policy.signers[1],activeFrom,activeUntil}]};
    blocked(check(manifest,signatures(),artifacts,p,n),'signer-window');
  }
  const p={...policy,signers:[policy.signers[0],{...policy.signers[1],activeFrom:950,activeUntil:1001}]};
  assert.deepEqual(check(manifest,signatures(),artifacts,p,1000),ready);
});
test('release attestation requires complete artifact set and blocks modified bytes even with valid signatures',()=>{
  for(const a of [null,[],[artifacts[0],artifacts[0]],[artifacts[0],{...artifacts[1],id:'other'}],
    [artifacts[0],null],[artifacts[0],{...artifacts[1],id:'bad id'}],[artifacts[0],{...artifacts[1],extra:true}]])
    blocked(check(manifest,signatures(),a),'artifacts');
  for(const artifact of ['changed',null,'',Buffer.alloc(10*1024*1024+1)])
    blocked(check(manifest,signatures(),[artifacts[0],{...artifacts[1],artifact}]),'gate');
});
test('release attestation fails closed even when signers approve failing flaky missing or unknown evidence',()=>{
  for(const gates of [[manifest.gates[0]],manifest.gates.map(g=>({...g,status:'failed'})),
    manifest.gates.map(g=>({...g,status:'skipped'})),manifest.gates.map(g=>({...g,status:'blocked'})),
    manifest.gates.map(g=>({...g,flaky:true})),[...manifest.gates,{id:'unknown',status:'passed',flaky:false,sha256:sha('x')}]]) {
    const m={...manifest,gates};
    const a=gates.map(g=>artifacts.find(x=>x.id===g.id)??{id:g.id,artifact:'x'});
    blocked(check(m,signatures(m),a),'gate');
  }
});
