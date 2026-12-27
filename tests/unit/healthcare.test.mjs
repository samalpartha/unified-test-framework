import test from 'node:test';
import assert from 'node:assert/strict';
import {generateFixture,validDate,evaluateEligibility,createHealthcareMock} from '../../demo/healthcare.mjs';
test('synthetic fixture reproducible and unique by seed',()=>{
  assert.deepEqual(generateFixture(0),generateFixture(0));assert.notEqual(generateFixture(1).members[0].id,generateFixture(2).members[0].id);
  assert.equal(generateFixture(4294967295).synthetic,true);
  for(const seed of [-1,4294967296,1.5,'a'])assert.throws(()=>generateFixture(seed));
});
test('strict date parser and eligibility boundaries, not clinical decisions',()=>{
  for(const value of [null,'2027-02-29','2027-02-30','2027-13-01','not-a-date'])assert.equal(validDate(value),false);
  assert.equal(validDate('2028-02-29'),true);
  const f=generateFixture(1),member=f.members[1],provider=f.providers[1];
  for(const [date,eligible] of [['2027-03-31',false],['2027-04-01',true],['2027-09-30',true],['2027-10-01',false]])assert.equal(evaluateEligibility(f,member.id,provider.id,date).body.eligible,eligible);
});
test('unknown session and invalid seed fail with no fixture created',()=>{
 const mock=createHealthcareMock(),query=new URLSearchParams(),session='unit';
 assert.equal(mock({method:'GET',path:'/api/mock/v1/eligibility',query,session}).status,404);
 assert.equal(mock({method:'POST',path:'/api/mock/v1/fixtures',query,session,body:{seed:-1}}).status,400);
 assert.equal(mock({method:'POST',path:'/api/mock/v1/fixtures',query,session,body:{seed:1}}).status,201);
});
