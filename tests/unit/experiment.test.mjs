import test from 'node:test';
import assert from 'node:assert/strict';
import {assignVariant} from '../../demo/experiment.mjs';
test('experiment assignment stable, bounded and balanced on synthetic sample',()=>{
  const results=Array.from({length:1000},(_,i)=>assignVariant('subject-'+i));
  for(let i=0;i<results.length;i++){assert.deepEqual(results[i],assignVariant('subject-'+i));assert.ok(results[i].bucket>=0&&results[i].bucket<100);}
  const a=results.filter(x=>x.variant==='A').length;assert.ok(a>=430&&a<=570,'deterministic assignment balance '+a);
  assert.throws(()=>assignVariant(''));assert.throws(()=>assignVariant(null));
});
