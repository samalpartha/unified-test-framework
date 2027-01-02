import {constants,KeyObject,verify} from 'node:crypto';
import {TextDecoder} from 'node:util';

const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const synthetic=x=>typeof x==='string'&&/^TEST-[A-Za-z0-9.-]{1,58}$/.test(x);
const epoch=x=>Number.isSafeInteger(x)&&x>=0;
const own=(x,k)=>Object.hasOwn(x,k);
const exact=(x,keys)=>obj(x)&&Object.keys(x).length===keys.length&&keys.every(k=>own(x,k));
const issuerValue=x=>typeof x==='string'&&/^https:\/\/[A-Za-z0-9.-]+\.invalid(?:\/[A-Za-z0-9._/-]*)?$/.test(x);
const scopes=new Set(['patient/Patient.r','patient/Patient.rs','patient/Patient.s',
  'patient/Observation.r','patient/Observation.rs','patient/Observation.s',
  'patient/Condition.r','patient/Condition.rs','patient/Condition.s']);
const resources=new Set(['Patient','Observation','Condition']);
const deny=reason=>({allowed:false,status:401,reason});
const forbid=reason=>({allowed:false,status:403,reason});

function decode(part){
  if(!/^[A-Za-z0-9_-]+$/.test(part))throw Error('ENCODING');
  const bytes=Buffer.from(part,'base64url');
  if(bytes.toString('base64url')!==part)throw Error('ENCODING');
  return bytes;
}
// Intentionally strict synthetic JWT profile: canonical JSON.stringify bytes,
// no duplicate keys, extensions or noncanonical serialization. Not a general JOSE library.
function decodeObject(part){
  const text=new TextDecoder('utf-8',{fatal:true}).decode(decode(part));
  const value=JSON.parse(text);
  if(!obj(value)||JSON.stringify(value)!==text)throw Error('ENCODING');
  return value;
}

// Reference-only fixture gate. The issuer and audience must use reserved .invalid
// hostnames and identities must be TEST-prefixed. No remote key retrieval.
export function createSyntheticSmartGate(policy){
  if(!obj(policy)||!issuerValue(policy.issuer)||!issuerValue(policy.audience)||
    !synthetic(policy.clientId)||!Number.isInteger(policy.maxLifetimeSeconds)||
    policy.maxLifetimeSeconds<1||policy.maxLifetimeSeconds>3600||
    !Array.isArray(policy.keys)||policy.keys.length<1||policy.keys.length>20||
    !Array.isArray(policy.revokedIds)||policy.revokedIds.length>10000)
    throw Error('SMART_POLICY');
  const {issuer,audience,clientId,maxLifetimeSeconds}=policy;
  const keys=new Map(), revoked=new Set();
  for(const item of policy.keys){
    if(!obj(item)||!synthetic(item.kid)||keys.has(item.kid)||
      !(item.key instanceof KeyObject)||item.key.type!=='public'||item.key.asymmetricKeyType!=='rsa'||
      !Number.isInteger(item.key.asymmetricKeyDetails?.modulusLength)||item.key.asymmetricKeyDetails.modulusLength<2048||
      !epoch(item.activeFrom)||!epoch(item.activeUntil)||item.activeUntil<=item.activeFrom)
      throw Error('SMART_KEY');
    keys.set(item.kid,{key:item.key,activeFrom:item.activeFrom,activeUntil:item.activeUntil});
  }
  for(const id of policy.revokedIds){
    if(!synthetic(id)||revoked.has(id))throw Error('SMART_REVOCATION');
    revoked.add(id);
  }
  return function authorize(token,request,now){
    if(!epoch(now))throw Error('SMART_TIME');
    if(typeof token!=='string'||token.length>8192)return deny('token');
    const parts=token.split('.');
    if(parts.length!==3)return deny('token');
    let header,claims,signature;
    try{
      header=decodeObject(parts[0]);claims=decodeObject(parts[1]);signature=decode(parts[2]);
    }catch{return deny('encoding');}
    if(!exact(header,['alg','typ','kid'])||header.alg!=='RS256'||header.typ!=='at+jwt'||!synthetic(header.kid))
      return deny('header');
    const key=keys.get(header.kid);
    if(!key||now<key.activeFrom||now>=key.activeUntil)return deny('key');
    if(!verify('sha256',Buffer.from(parts[0]+'.'+parts[1]),{key:key.key,padding:constants.RSA_PKCS1_PADDING},signature))
      return deny('signature');
    if(!exact(claims,['iss','aud','client_id','sub','tenant','patient','iat','nbf','exp','jti','scope'])||
      claims.iss!==issuer||claims.aud!==audience||claims.client_id!==clientId||
      ![claims.sub,claims.tenant,claims.patient,claims.jti].every(synthetic))
      return deny('claims');
    if(![claims.iat,claims.nbf,claims.exp].every(epoch)||claims.iat>claims.nbf||
      claims.nbf>now||claims.exp<=now||claims.exp<=claims.nbf||
      claims.exp-claims.iat>maxLifetimeSeconds||claims.iat<key.activeFrom)
      return deny('lifecycle');
    if(revoked.has(claims.jti))return deny('revoked');
    if(typeof claims.scope!=='string'||claims.scope.length>512)return deny('scope-format');
    const granted=claims.scope.split(' ');
    if(!granted.every(s=>scopes.has(s))||new Set(granted).size!==granted.length)
      return deny('scope-format');
    // Request fields must describe the server-resolved target, never caller-asserted ownership.
    if(!obj(request)||!synthetic(request.tenant)||!synthetic(request.patient)||
      !resources.has(request.resource)||!['read','search'].includes(request.action))
      return forbid('target');
    if(request.tenant!==claims.tenant||request.patient!==claims.patient)return forbid('isolation');
    const operation=request.action==='read'?'r':'s';
    if(!granted.some(s=>s.startsWith('patient/'+request.resource+'.')&&s.split('.')[1].includes(operation)))
      return forbid('scope');
    return {allowed:true,status:200,reason:'policy'};
  };
}

// Single-page, patient-scoped synthetic FHIR searchset oracle. Does not follow
// links or claim full FHIR conformance. A complete page is required for this fixture.
export function assessSyntheticPatientSearch(bundle,context){
  const fail=reason=>({ok:false,reason});
  if(!obj(context))return fail('config');
  const {patient,resource}=context;
  if(!synthetic(patient)||!resources.has(resource))return fail('config');
  if(!obj(bundle)||bundle.resourceType!=='Bundle'||bundle.type!=='searchset'||
    !Number.isSafeInteger(bundle.total)||bundle.total<0||bundle.total>1000||
    (bundle.entry!==undefined&&!Array.isArray(bundle.entry)))return fail('bundle');
  if(bundle.link!==undefined&&(!Array.isArray(bundle.link)||Array.from(bundle.link).some(link=>
    !obj(link)||link.relation!=='self'||typeof link.url!=='string')))return fail('pagination');
  const entries=bundle.entry??[];
  if(entries.length!==bundle.total)return fail('count');
  const ids=new Set();
  for(const entry of entries){
    if(!obj(entry)||!obj(entry.search)||entry.search.mode!=='match'||!obj(entry.resource)||
      entry.resource.resourceType!==resource||!synthetic(entry.resource.id))return fail('entry');
    const item=entry.resource;
    if(ids.has(item.id))return fail('duplicate');
    ids.add(item.id);
    if(resource==='Patient'?item.id!==patient:!obj(item.subject)||item.subject.reference!=='Patient/'+patient)
      return fail('isolation');
  }
  return {ok:true,count:ids.size};
}
