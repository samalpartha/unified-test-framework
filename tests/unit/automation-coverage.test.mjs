import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluateCoverage} from '../../scripts/automation-coverage.mjs';
const plan={web:{'@smoke':1},api:{'@bvt':1}};
const scenarios=[{id:'SDD-WEB-001',requirement:'REQ-X-001',channel:'web'},{id:'SDD-API-001',requirement:'REQ-X-001',channel:'api'}];
const row=(project='web')=>({id:project,project,title:'SDD-'+project.toUpperCase()+'-001 title',tags:[project==='web'?'@smoke':'@bvt'],annotations:[{type:'requirement',description:'REQ-X-001'}],expectedStatus:'passed',outcome:'expected',attempts:[{retry:0,status:'passed'}]});
const execution=(tests)=>({version:1,status:'passed',errors:[],tests});
test('coverage is scoped to selected projects and observed clean executions',()=>{
  const result=evaluateCoverage(plan,scenarios,execution([row(),row('api')]),['web','api']);
  assert.equal(result.gate,true);assert.equal(result.scenarioCoverage.pct,100);assert.equal(result.requirementCoverage.verified,1);
});
test('missing, skipped, failed, expected-failure and flaky outcomes fail closed',()=>{
  for(const patch of [
    {attempts:[]},{attempts:[{retry:0,status:'skipped'}]},{attempts:[{retry:0,status:'failed'}]},
    {expectedStatus:'failed'},{outcome:'flaky',attempts:[{retry:0,status:'failed'},{retry:1,status:'passed'}]},
    {annotations:[]},
    {annotations:[{type:'requirement',description:'REQ-X-001'},{type:'locator-healed',description:'a -> b'}]}
  ])assert.equal(evaluateCoverage(plan,scenarios,execution([{...row(),...patch},row('api')]),['web','api']).gate,false);
  assert.equal(evaluateCoverage(plan,scenarios,execution([row()]),['web','api']).gate,false);
});
test('duplicate IDs, malformed evidence, runner failure and incorrect scopes never pass',()=>{
  assert.throws(()=>evaluateCoverage(plan,scenarios,execution([row(),row()]),['web']));
  assert.throws(()=>evaluateCoverage(plan,scenarios,{},['web']));
  assert.throws(()=>evaluateCoverage(plan,scenarios,execution([row()]),['other']));
  assert.equal(evaluateCoverage(plan,scenarios,{...execution([row()]),errors:['runner error']},['web']).gate,false);
  assert.equal(evaluateCoverage(plan,scenarios,{...execution([row()]),status:'failed'},['web']).gate,false);
});
