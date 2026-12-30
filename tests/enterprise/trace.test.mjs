import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {createTraceCollector} from '../../packages/quality-core/index.mjs';
test('correlated trace evidence preserves errors without sensitive payloads',async()=>{
  const trace=createTraceCollector();
  await trace.span('claim.lookup',async parent=>{
    assert.match(parent,/^00-[a-f0-9]{32}-[a-f0-9]{16}-01$/);
    await trace.span('database.query',async child=>assert.equal(child.split('-')[1],parent.split('-')[1]));
    await assert.rejects(trace.span('provider.error',async()=>{throw Error('synthetic-secret-value');}),/synthetic-secret/);
  });
  const records=trace.snapshot();assert.equal(records.length,3);
  const root=records.find(r=>r.name==='claim.lookup');
  assert.equal(root.parentSpanId,null);
  assert.ok(records.filter(r=>r.name!==root.name).every(r=>r.parentSpanId===root.spanId&&r.traceId===root.traceId));
  assert.equal(records.find(r=>r.name==='provider.error').status,'error');
  assert.ok(records.every(r=>r.durationMs>=0));
  assert.ok(!JSON.stringify(records).includes('synthetic-secret-value'));
  await assert.rejects(trace.span('bad name',()=>{}));
  mkdirSync('artifacts/enterprise',{recursive:true});writeFileSync('artifacts/enterprise/trace.json',JSON.stringify(records,null,2));
});
