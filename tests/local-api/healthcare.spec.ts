import {test,expect} from '../../src/fixtures/local';
import Ajv from 'ajv';
import {readFileSync} from 'node:fs';
const schema=JSON.parse(readFileSync(new URL('../../contracts/healthcare-mock.schema.json',import.meta.url),'utf8'));
import type {APIRequestContext} from '@playwright/test';

const ajv=new Ajv({allErrors:true});ajv.addSchema(schema);
const assertContract=(kind:string,body:unknown)=>{
  const check=ajv.compile({$ref:schema.$id+'#/definitions/'+kind});
  expect(check(body),JSON.stringify(check.errors)).toBeTruthy();
};
const base='/api/mock/v1';
const fixture=async (request:APIRequestContext,headers:Record<string,string>,seed=1234)=>{
  const r=await request.post(base+'/fixtures',{headers,data:{seed}});expect(r.status()).toBe(201);
  const data=await r.json();assertContract('fixture',data);return data;
};
const route=(name:string,params:Record<string,string>)=>base+'/'+name+'?'+new URLSearchParams(params);

test('synthetic data factory deterministic, redacted and contract validated',{tag:['@healthcare','@contract','@test-data','@integration','@regression']},async({request,headers})=>{
  const a=await fixture(request,headers);const b=await fixture(request,headers);
  expect(a).toEqual(b);expect(a.synthetic).toBe(true);
  expect(JSON.stringify(a)).not.toMatch(/ssn|birthdate|firstName|lastName|address|email/i);
  for(const seed of [-1,4294967296,1.5]){const r=await request.post(base+'/fixtures',{headers,data:{seed}});expect(r.status()).toBe(400);assertContract('error',await r.json());}
  const bad=await request.post(base+'/fixtures',{headers,data:{seed:1,name:'not-allowed'}});expect(bad.status()).toBe(400);
  expect((await request.get(base+'/fixtures',{headers})).status()).toBe(405);
});
for(const [date,eligible] of [['2026-12-31',false],['2027-01-01',true],['2027-12-31',true],['2028-01-01',false]] as const){
  test('synthetic eligibility boundary '+date,{tag:['@healthcare','@boundary','@contract','@regression','@uat']},async({request,headers})=>{
    const f=await fixture(request,headers);
    const r=await request.get(route('eligibility',{memberId:f.members[0].id,providerId:f.providers[0].id,serviceDate:date}),{headers});
    expect(r.status()).toBe(200);const body=await r.json();assertContract('eligibility',body);expect(body.eligible).toBe(eligible);expect(body.network).toBe('in-network');
  });
}
test('eligibility out-of-network, invalid dates, missing members and recovery',{tag:['@healthcare','@contract','@negative','@resilience','@integration','@regression']},async({request,headers})=>{
  const f=await fixture(request,headers);const args={memberId:f.members[1].id,providerId:f.providers[1].id,serviceDate:'2027-05-01'};
  const r=await request.get(route('eligibility',args),{headers});expect(r.status()).toBe(200);expect(await r.json()).toMatchObject({eligible:true,network:'out-of-network'});
  for(const serviceDate of ['2027-02-30','invalid','2027-13-01'])expect((await request.get(route('eligibility',{...args,serviceDate}),{headers})).status()).toBe(400);
  expect((await request.get(route('eligibility',{...args,memberId:'TEST-MEMBER-0-0'}),{headers})).status()).toBe(404);
  const failure=await request.get(route('eligibility',{...args,fault:'unavailable'}),{headers});expect(failure.status()).toBe(503);assertContract('error',await failure.json());
  expect((await request.get(route('eligibility',args),{headers})).status()).toBe(200);
});
test('synthetic prior authorization decision contract',{tag:['@healthcare','@contract','@decision','@regression','@uat']},async({request,headers})=>{
  await fixture(request,headers);
  for(const [serviceCode,decision] of [['TEST-ROUTINE','not-required'],['TEST-ADVANCED','required']]){
    const r=await request.get(route('authorization',{serviceCode}),{headers});expect(r.status()).toBe(200);
    const body=await r.json();assertContract('authorization',body);expect(body.decision).toBe(decision);
  }
  expect((await request.get(route('authorization',{serviceCode:'INVALID'}),{headers})).status()).toBe(400);
});
test('synthetic claim lifecycle, concurrent idempotency, isolation and schema',{tag:['@healthcare','@contract','@state','@concurrency','@security','@integration','@regression','@uat']},async({request,headers})=>{
  const f=await fixture(request,headers),data={memberId:f.members[0].id,providerId:f.providers[0].id,serviceDate:'2027-01-01',amountCents:10000,idempotencyKey:'synthetic-claim'};
  const responses=await Promise.all([request.post(base+'/claims',{headers,data}),request.post(base+'/claims',{headers,data})]);
  expect(responses.map(r=>r.status()).sort()).toEqual([200,201]);
  const claims=await Promise.all(responses.map(r=>r.json()));expect(claims[0]).toEqual(claims[1]);assertContract('claim',claims[0]);const id=claims[0].id;
  expect((await request.post(base+'/claims',{headers,data:{...data,amountCents:10001}})).status()).toBe(409);
  const other={'X-Test-Session':'other-'+headers['X-Test-Session']};
  expect((await request.get(base+'/claims/'+id,{headers:other})).status()).toBe(404);
  await fixture(request,other,999);expect((await request.get(base+'/claims/'+id,{headers:other})).status()).toBe(404);
  expect((await request.patch(base+'/claims/'+id,{headers,data:{status:'completed'}})).status()).toBe(409);
  expect((await request.patch(base+'/claims/'+id,{headers,data:{status:'unknown'}})).status()).toBe(400);
  for(const status of ['in-review','completed']){
    const r=await request.patch(base+'/claims/'+id,{headers,data:{status}});expect(r.status()).toBe(200);assertContract('claim',await r.json());
  }
  const result=await request.get(base+'/claims/'+id,{headers});expect(result.status()).toBe(200);expect((await result.json()).status).toBe('completed');
  expect((await request.delete(base+'/claims/'+id,{headers})).status()).toBe(405);
});
test('synthetic claim negative inputs and amount boundaries',{tag:['@healthcare','@boundary','@partition','@contract','@negative','@regression']},async({request,headers})=>{
  const f=await fixture(request,headers),data={memberId:f.members[0].id,providerId:f.providers[0].id,serviceDate:'2027-06-01',amountCents:100,idempotencyKey:'sample'};
  for(const [amountCents,status] of [[0,400],[1,201],[10000000,201],[10000001,400],[1.25,400]]){
    const r=await request.post(base+'/claims',{headers,data:{...data,amountCents,idempotencyKey:'amount-'+amountCents.toString().replace('.','-')}});expect(r.status()).toBe(status);
  }
  for(const [patch,status] of [[{serviceDate:'2026-12-31'},422],[{memberId:'TEST-MEMBER-0-0'},404],[{serviceDate:'2027-02-30'},400],[{extra:'not-allowed'},400]] as const){
    expect((await request.post(base+'/claims',{headers,data:{...data,...patch}})).status()).toBe(status);
  }
  expect((await request.get(base+'/unknown',{headers})).status()).toBe(404);
});
