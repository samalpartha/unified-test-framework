import {createHash,KeyObject,verify} from 'node:crypto';
import {assessReleaseEvidence} from './assurance.mjs';

const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const code=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(x);
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const revision=x=>typeof x==='string'&&/^[a-f0-9]{40}$/.test(x);
const time=x=>Number.isSafeInteger(x)&&x>=0;
const exact=(x,keys)=>object(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const fail=reason=>({ready:false,reason});
const fields=['version','revision','environment','runId','observedAt','gates'];
const gateFields=['id','status','flaky','sha256'];

// Fixed signed data format. A domain separator avoids reusing signatures from
// another protocol; field and gate order are deterministic. No private keys here.
export function releaseAttestationBytes(manifest,signerId){
  if(!exact(manifest,fields)||manifest.version!==1||!revision(manifest.revision)||
    !code(manifest.environment)||!code(manifest.runId)||!time(manifest.observedAt)||
    !Array.isArray(manifest.gates)||manifest.gates.length<1||manifest.gates.length>1000||!code(signerId))
    throw Error('ATTESTATION_FORMAT');
  const seen=new Set(),gates=[];
  for(const g of manifest.gates){
    if(!exact(g,gateFields)||!code(g.id)||seen.has(g.id)||!['passed','failed','skipped','blocked'].includes(g.status)||
      typeof g.flaky!=='boolean'||!hash(g.sha256))throw Error('ATTESTATION_GATE');
    seen.add(g.id);gates.push({id:g.id,status:g.status,flaky:g.flaky,sha256:g.sha256});
  }
  gates.sort((a,b)=>Buffer.compare(Buffer.from(a.id),Buffer.from(b.id)));
  return Buffer.from(JSON.stringify({domain:'unified-quality.release-attestation.v1',signerId,version:1,
    revision:manifest.revision,environment:manifest.environment,runId:manifest.runId,
    observedAt:manifest.observedAt,gates}));
}

// Verify exact revision/run/environment, fresh sign-off, independent pinned
// Ed25519 public keys, and actual artifact bytes. Source authorization and
// real separation of duties still depend on the caller's trusted policy.
export function verifyReleaseAttestation(policy,manifest,signatures,artifacts,now){
  if(!object(policy)||!revision(policy.revision)||!code(policy.environment)||!code(policy.runId)||
    !time(policy.maxAgeMs)||policy.maxAgeMs===0||!time(now)||
    !Array.isArray(policy.required)||policy.required.length<1||policy.required.length>1000||
    !Array.from(policy.required).every(code)||new Set(policy.required).size!==policy.required.length||
    !Array.isArray(policy.signers)||policy.signers.length<2||policy.signers.length>20)
    throw Error('ATTESTATION_POLICY');
  const trusted=new Map(),fingerprints=new Set();
  for(const s of policy.signers){
    if(!object(s)||!code(s.id)||trusted.has(s.id)||!(s.key instanceof KeyObject)||
      s.key.type!=='public'||s.key.asymmetricKeyType!=='ed25519'||
      !time(s.activeFrom)||!time(s.activeUntil)||s.activeUntil<=s.activeFrom)
      throw Error('ATTESTATION_SIGNER');
    const fp=createHash('sha256').update(s.key.export({type:'spki',format:'der'})).digest('hex');
    if(fingerprints.has(fp))throw Error('ATTESTATION_SIGNER');
    fingerprints.add(fp);trusted.set(s.id,s);
  }
  try{releaseAttestationBytes(manifest,policy.signers[0].id);}catch{return fail('manifest');}
  if(manifest.revision!==policy.revision||manifest.environment!==policy.environment||manifest.runId!==policy.runId)
    return fail('binding');
  if(manifest.observedAt>now||now-manifest.observedAt>policy.maxAgeMs)return fail('freshness');
  if(!Array.isArray(signatures)||signatures.length!==trusted.size)return fail('signatures');
  const observed=new Set();
  for(const s of signatures){
    if(!exact(s,['id','signature'])||!trusted.has(s.id)||observed.has(s.id)||
      typeof s.signature!=='string'||!/^[A-Za-z0-9_-]{86}$/.test(s.signature))return fail('signatures');
    const key=trusted.get(s.id),sig=Buffer.from(s.signature,'base64url');
    if(sig.length!==64||sig.toString('base64url')!==s.signature)return fail('signatures');
    if(manifest.observedAt<key.activeFrom||manifest.observedAt>=key.activeUntil||
      now<key.activeFrom||now>=key.activeUntil)return fail('signer-window');
    const bytes=releaseAttestationBytes(manifest,s.id);
    if(!verify(null,bytes,key.key,sig))return fail('signature');
    observed.add(s.id);
  }
  if(!Array.isArray(artifacts)||artifacts.length!==manifest.gates.length)return fail('artifacts');
  const content=new Map();
  for(const a of artifacts){
    if(!exact(a,['id','artifact'])||!code(a.id)||content.has(a.id))return fail('artifacts');
    content.set(a.id,a.artifact);
  }
  if(manifest.gates.some(g=>!content.has(g.id)))return fail('artifacts');
  const gate=assessReleaseEvidence({revision:policy.revision,environment:policy.environment,
    required:policy.required,maxAgeMs:policy.maxAgeMs},manifest.gates.map(g=>({...g,
    revision:manifest.revision,environment:manifest.environment,observedAt:manifest.observedAt,
    artifact:content.get(g.id)})),now);
  return gate.ready?{ready:true,reason:'verified',signerCount:observed.size,gateCount:gate.results.length}:fail('gate');
}
