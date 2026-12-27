import Ajv from 'ajv';
import contract from '../contracts/healthcare-mock.schema.json' with {type:'json'};
const ajv=new Ajv({allErrors:true});ajv.addSchema(contract);
const validators=Object.fromEntries(['seed','claimInput','transition'].map(k=>[k,ajv.compile({$ref:contract.$id+'#/definitions/'+k})]));
const reply=(status,body)=>({status,body});
const error=(status,message)=>reply(status,{error:message});
export function validDate(date){
  if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date))return false;
  const parsed=new Date(date+'T00:00:00Z');
  return !Number.isNaN(parsed.valueOf())&&parsed.toISOString().slice(0,10)===date;
}
/** Entirely synthetic: no names, addresses, dates of birth, real IDs or claim information. */
export function generateFixture(seed){
  if(!validators.seed({seed}))throw Error('invalid synthetic seed');
  const start='2027-01-01',end='2027-12-31';
  return {synthetic:true,seed,members:[
    {id:'TEST-MEMBER-'+seed+'-1',plan:'TEST-HMO',coverageStart:start,coverageEnd:end},
    {id:'TEST-MEMBER-'+seed+'-2',plan:'TEST-PPO',coverageStart:'2027-04-01',coverageEnd:'2027-09-30'}
  ],providers:[
    {id:'TEST-PROVIDER-'+seed+'-1',network:'in-network'},
    {id:'TEST-PROVIDER-'+seed+'-2',network:'out-of-network'}
  ]};
}
export function evaluateEligibility(fixture,memberId,providerId,serviceDate){
  if(!validDate(serviceDate))return error(400,'Invalid service date');
  const member=fixture.members.find(m=>m.id===memberId),provider=fixture.providers.find(p=>p.id===providerId);
  if(!member||!provider)return error(404,'Synthetic resource not found');
  return reply(200,{memberId,providerId,serviceDate,eligible:serviceDate>=member.coverageStart&&serviceDate<=member.coverageEnd,network:provider.network});
}
export function createHealthcareMock(){
  const sessions=new Map();
  return ({method,path,query,session,body})=>{
    if(path==='/api/mock/v1/fixtures'){
      if(method!=='POST')return error(405,'Method not allowed');
      if(!validators.seed(body))return error(400,'Invalid synthetic seed');
      const fixture=generateFixture(body.seed);
      if(sessions.get(session)?.fixture.seed!==body.seed)sessions.set(session,{fixture,claims:new Map(),keys:new Map()});
      return reply(201,fixture);
    }
    const state=sessions.get(session);
    if(!state)return error(404,'Create synthetic fixture first');
    if(query.get('fault')==='unavailable')return error(503,'Synthetic upstream unavailable');
    if(path==='/api/mock/v1/eligibility'&&method==='GET')return evaluateEligibility(state.fixture,query.get('memberId'),query.get('providerId'),query.get('serviceDate'));
    if(path==='/api/mock/v1/authorization'&&method==='GET'){
      const serviceCode=query.get('serviceCode');
      if(!['TEST-ROUTINE','TEST-ADVANCED'].includes(serviceCode))return error(400,'Unknown synthetic service code');
      return reply(200,{serviceCode,decision:serviceCode==='TEST-ADVANCED'?'required':'not-required'});
    }
    if(path==='/api/mock/v1/claims'&&method==='POST'){
      if(!validators.claimInput(body)||!validDate(body.serviceDate))return error(400,'Invalid synthetic claim');
      const {idempotencyKey,...input}=body;
      const canonical=JSON.stringify([input.memberId,input.providerId,input.serviceDate,input.amountCents]);
      const prior=state.keys.get(idempotencyKey);
      if(prior)return prior.canonical===canonical?reply(200,state.claims.get(prior.id)):error(409,'Idempotency conflict');
      const eligibility=evaluateEligibility(state.fixture,input.memberId,input.providerId,input.serviceDate);
      if(eligibility.status!==200)return eligibility;
      if(!eligibility.body.eligible)return error(422,'Synthetic coverage inactive');
      const id='TEST-CLAIM-'+state.fixture.seed+'-'+(state.claims.size+1);
      const claim={id,...input,status:'received'};state.claims.set(id,claim);state.keys.set(idempotencyKey,{canonical,id});
      return reply(201,claim);
    }
    const match=/^\/api\/mock\/v1\/claims\/(TEST-CLAIM-\d+-\d+)$/.exec(path);
    if(!match)return error(404,'Unknown synthetic route');
    const claim=state.claims.get(match[1]);if(!claim)return error(404,'Synthetic claim not found');
    if(method==='GET')return reply(200,claim);
    if(method!=='PATCH')return error(405,'Method not allowed');
    if(!validators.transition(body))return error(400,'Invalid transition body');
    if(!((claim.status==='received'&&body.status==='in-review')||(claim.status==='in-review'&&body.status==='completed')))return error(409,'Invalid synthetic claim transition');
    claim.status=body.status;return reply(200,claim);
  };
}
