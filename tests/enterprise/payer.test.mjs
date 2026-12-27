import test from 'node:test';
import assert from 'node:assert/strict';
import {adjudicateExample,appealTransition,validateEnrollment,pharmacyExample} from '../../packages/quality-core/index.mjs';
test('synthetic benefit financial invariants and rounding',()=>{
  const base={allowedCents:10001,deductibleRemainingCents:1000,coinsuranceBps:2000,outOfPocketRemainingCents:10000};
  assert.deepEqual(adjudicateExample(base),{memberCents:2800,planCents:7201});
  assert.deepEqual(adjudicateExample({...base,outOfPocketRemainingCents:0}),{memberCents:0,planCents:10001});
  for(const allowedCents of [0,1,999,1000,1001,100000000]){
    const r=adjudicateExample({...base,allowedCents});assert.equal(r.memberCents+r.planCents,allowedCents);assert.ok(r.memberCents>=0&&r.planCents>=0);
  }
  assert.throws(()=>adjudicateExample({...base,coinsuranceBps:10001}));assert.throws(()=>adjudicateExample({...base,allowedCents:-1}));
});
test('synthetic enrollment rejects invalid dates, overlap and duplicate events',()=>{
  const a={id:'1',member:'SYN-1',plan:'SYN-PPO',start:'2027-01-01',end:'2027-06-30'};
  assert.deepEqual(validateEnrollment([a,{...a,id:'2',start:'2027-07-01',end:'2027-12-31'}]),[]);
  assert.deepEqual(validateEnrollment([a,{...a,id:'2'},a,{...a,id:'3',start:'2027-02-30'}]),['Overlapping enrollment','Duplicate or missing enrollment identifier','Invalid enrollment period']);
});
test('synthetic appeal and pharmacy decision state boundaries',()=>{
  assert.equal(appealTransition('submitted','review'),'review');assert.equal(appealTransition('review','overturned'),'overturned');
  for(const [a,b] of [['submitted','upheld'],['overturned','review'],['unknown','review']])assert.throws(()=>appealTransition(a,b));
  for(const daysSupply of [1,90])assert.equal(pharmacyExample({daysSupply,formularyTier:3,authorization:false}),'authorization-required');
  assert.equal(pharmacyExample({daysSupply:30,formularyTier:3,authorization:true}),'accepted');
  assert.equal(pharmacyExample({daysSupply:30,formularyTier:1,authorization:false}),'accepted');
  for(const daysSupply of [0,91,1.5])assert.throws(()=>pharmacyExample({daysSupply,formularyTier:1,authorization:false}));
});
