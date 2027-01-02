import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { qualityReport } from './quality.mjs';

const object = x => x!==null&&typeof x==='object'&&!Array.isArray(x);
const code = x => typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(x);
const hash = x => typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const revision = x => typeof x==='string'&&/^[a-f0-9]{40}$/.test(x);
const time = x => Number.isSafeInteger(x)&&x>=0;
const ensure=(condition,error)=>{if(!condition)throw Error(error);};

// FHIR R4 $validate response oracle: HTTP failure means validation unavailable,
// not an invalid resource. Do not retain raw OperationOutcome diagnostics.
export function classifyFhirValidation(response) {
  if(!object(response))return {verdict:'blocked',reason:'malformed'};
  const {httpStatus,body}=response;
  if(httpStatus!==200)return {verdict:'blocked',reason:'transport'};
  if(!object(body)||body.resourceType!=='OperationOutcome'||!Array.isArray(body.issue)||
    body.issue.length===0||body.issue.length>1000)return {verdict:'blocked',reason:'malformed'};
  let errors=0,warnings=0;
  for(const item of body.issue){
    if(!object(item)||!['fatal','error','warning','information'].includes(item.severity)||
      !code(item.code))return {verdict:'blocked',reason:'malformed'};
    if(item.severity==='fatal'||item.severity==='error')errors++;
    else if(item.severity==='warning')warnings++;
  }
  return {verdict:errors?'invalid':'valid',errors,warnings};
}

// Adapter contract for an already authorized validator. It is not a FHIR validator.
// Each approved profile must have at least one positive and negative fixture.
// Identity and canonical profile are bound to the configured adapter, not inferred from HTTP 200.
export async function runProfileAssurance({profiles,cases,adapter,timeoutMs=5000}){
  ensure(Array.isArray(profiles)&&profiles.length>0&&profiles.length<=100&&
    Array.from(profiles).every(code)&&new Set(profiles).size===profiles.length,'PROFILE_CONFIG');
  ensure(Array.isArray(cases)&&cases.length>0&&cases.length<=1000&&
    typeof adapter?.validate==='function'&&code(adapter.id)&&
    Number.isInteger(timeoutMs)&&timeoutMs>=1&&timeoutMs<=60000,'PROFILE_CONFIG');
  const known=new Set(profiles),ids=new Set();
  for(const c of cases){
    ensure(object(c)&&code(c.id)&&!ids.has(c.id)&&known.has(c.profile)&&
      ['valid','invalid'].includes(c.expected)&&Object.hasOwn(c,'fixture'),'PROFILE_CASE');
    ids.add(c.id);
  }
  for(const profile of profiles)
    ensure(['valid','invalid'].every(expected=>cases.some(c=>c.profile===profile&&c.expected===expected)),'PROFILE_POLARITY');
  const results=[];
  for(const c of cases){
    const controller=new AbortController();let handle;
    let verdict;
    try{
      const timeout=new Promise(resolve=>{
        handle=setTimeout(()=>{controller.abort();resolve({verdict:'blocked',reason:'timeout'});},timeoutMs);
      });
      const work=Promise.resolve().then(()=>adapter.validate({profile:c.profile,fixture:c.fixture,signal:controller.signal}))
        .then(result=>{
          if(!object(result)||result.adapterId!==adapter.id||result.profile!==c.profile)
            return {verdict:'blocked',reason:'binding'};
          return classifyFhirValidation(result);
        });
      verdict=await Promise.race([timeout,work]);
    }catch{verdict={verdict:'blocked',reason:'adapter-error'};}
    finally{clearTimeout(handle);}
    results.push({id:c.id,profile:c.profile,expected:c.expected,observed:verdict.verdict,
      status:verdict.verdict===c.expected?'passed':verdict.verdict==='blocked'?'blocked':'failed',
      ...(verdict.reason?{reason:verdict.reason}:{})});
  }
  return {ok:results.every(r=>r.status==='passed'),results};
}

// Artifact digest verification is integrity checking, not proof of trusted origin.
// Trusted policy, evidence metadata and source authorization are the caller's responsibility.
export function assessReleaseEvidence(policy,evidence,now){
  ensure(object(policy)&&revision(policy.revision)&&code(policy.environment)&&
    time(policy.maxAgeMs)&&policy.maxAgeMs>0&&time(now)&&
    Array.isArray(policy.required)&&policy.required.length>0&&policy.required.length<=1000&&
    Array.from(policy.required).every(code)&&new Set(policy.required).size===policy.required.length,'RELEASE_POLICY');
  ensure(Array.isArray(evidence)&&evidence.length<=2000,'RELEASE_EVIDENCE');
  const required=new Set(policy.required),seen=new Map(),unexpected=[];
  for(const e of evidence){
    if(!object(e)||!code(e.id)||!required.has(e.id)){unexpected.push('unknown-evidence');continue;}
    if(seen.has(e.id)){seen.set(e.id,{id:e.id,status:'blocked',reason:'duplicate'});continue;}
    let reason;
    if(e.revision!==policy.revision||e.environment!==policy.environment)reason='binding';
    else if(!time(e.observedAt)||e.observedAt>now||now-e.observedAt>policy.maxAgeMs)reason='freshness';
    else if(e.status!=='passed'||e.flaky!==false)reason='outcome';
    else if(!hash(e.sha256)||!(typeof e.artifact==='string'||Buffer.isBuffer(e.artifact))||
      Buffer.byteLength(e.artifact)===0||Buffer.byteLength(e.artifact)>10*1024*1024)reason='artifact';
    else if(createHash('sha256').update(e.artifact).digest('hex')!==e.sha256)reason='digest';
    seen.set(e.id,{id:e.id,status:reason?'blocked':'passed',...(reason?{reason}:{})});
  }
  const results=policy.required.map(id=>seen.get(id)??{id,status:'blocked',reason:'missing'});
  return {ready:unexpected.length===0&&results.every(r=>r.status==='passed'),results,unexpectedCount:unexpected.length};
}

// Pure authorization test oracle. Principal is an independently verified identity context;
// never pass decoded, unverified JWT claims to this function.
export function healthcareScopeDecision(policy,principal,request,now){
  ensure(object(policy)&&typeof policy.issuer==='string'&&policy.issuer.length>0&&
    typeof policy.audience==='string'&&policy.audience.length>0&&time(now),'SCOPE_POLICY');
  const deny=reason=>({allowed:false,reason});
  if(!object(principal)||principal.verified!==true||principal.issuer!==policy.issuer||
    principal.audience!==policy.audience||!time(principal.issuedAt)||!time(principal.expiresAt)||
    principal.issuedAt>now||principal.expiresAt<=now||principal.expiresAt<=principal.issuedAt)
    return deny('identity');
  if(!object(request)||!code(request.tenant)||!code(principal.tenant)||
    principal.tenant!==request.tenant||!code(request.patient)||!code(principal.subject))
    return deny('isolation');
  const scopes={read:'patient.read',submit:'claim.submit',review:'claim.review'};
  if(typeof request.action!=='string'||!Object.hasOwn(scopes,request.action)||!Array.isArray(principal.scopes)||
    !Array.from(principal.scopes).every(code)||!principal.scopes.includes(scopes[request.action]))
    return deny('scope');
  if(request.action==='read'){
    if(principal.role!=='member'||principal.subject!==request.patient)return deny('relationship');
  }else if(request.action==='submit'){
    if(principal.role!=='provider'||principal.assignedPatient!==request.patient)return deny('relationship');
  }else if(principal.role!=='reviewer'||principal.assignedPatient!==request.patient)return deny('relationship');
  return {allowed:true,reason:'policy'};
}

// Bind the actual reporter output to this run and independently reconstruct the
// catalog gate before the enterprise runner exits successfully.
export function verifyEnterpriseEvidence({catalog,reportText,manifest,context,now,maxAgeMs=600000}){
  try {
    if(!object(context)||!code(context.runId)||!object(manifest)||manifest.runId!==context.runId||
      typeof reportText!=='string'||Buffer.byteLength(reportText)>10*1024*1024)return false;
    const report=JSON.parse(reportText);
    if(!object(report)||report.runnerPassed!==true||report.ok!==true||
      !isDeepStrictEqual(report.context,context)||report.observedAt!==manifest.observedAt||
      !Array.isArray(report.requirements)||!Array.isArray(report.unexpected)||report.unexpected.length!==0)return false;
    const outcomes=report.requirements.flatMap(r=>r.tests);
    const checked=qualityReport(catalog,outcomes);
    if(!checked.ok||checked.passed!==report.passed||checked.total!==report.total||
      !isDeepStrictEqual(checked.requirements,report.requirements))return false;
    return assessReleaseEvidence({revision:context.revision,environment:context.environment,maxAgeMs,
      required:['enterprise']},[{...manifest,artifact:reportText}],now).ready;
  }catch{return false;}
}
