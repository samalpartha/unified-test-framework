import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeTitle, transition, TITLE_MIN, TITLE_MAX} from '../../demo/domain.mjs';
import {boundaryValues, equivalencePartitions, orthogonalL9, orthogonalL18, pairwise} from '../../src/design/techniques.ts';
test('title bounds and partitions',()=>{assert.equal(TITLE_MIN,1);assert.equal(TITLE_MAX,80);for(const v of [null,0,{},'', '  ','x'.repeat(81)])assert.equal(normalizeTitle(v),null);for(const n of [1,2,79,80])assert.equal(normalizeTitle('x'.repeat(n)),'x'.repeat(n));assert.equal(normalizeTitle('  title  '),'title');});
test('state model legal and illegal transitions',()=>{assert.equal(transition('active','complete'),'completed');assert.equal(transition('completed','reopen'),'active');for(const s of ['active','completed'])assert.equal(transition(s,'delete'),'deleted');for(const [s,a] of [['active','reopen'],['completed','complete'],['deleted','delete'],['deleted','reopen'],['unknown','complete'],['active','unknown']])assert.equal(transition(s,a),null);});
test('boundary generator guards and deduplicates',()=>{assert.deepEqual(boundaryValues(1,80),[0,1,2,79,80,81]);assert.deepEqual(boundaryValues(1,1),[0,1,2]);assert.throws(()=>boundaryValues(4,1));assert.throws(()=>boundaryValues(1.5,4));assert.throws(()=>boundaryValues(Number.MIN_SAFE_INTEGER,0));});
test('partition representative checks',()=>{const p=[{name:'empty',representative:null,valid:false},{name:'normal',representative:'ok',valid:true}];assert.deepEqual(equivalencePartitions(p),p);assert.throws(()=>equivalencePartitions([]));assert.throws(()=>equivalencePartitions([p[0],p[0]]));});
function coverage(rows, factors, exactlyOnce=false){for(let i=0;i<factors.length;i++)for(let j=i+1;j<factors.length;j++)for(const a of factors[i])for(const b of factors[j]){const n=rows.filter(r=>r[i]===a&&r[j]===b).length;assert.ok(n>=1);if(exactlyOnce)assert.equal(n,1);}}
test('L9 has exact pairwise balance',()=>{const f=[[1,2,3],[4,5,6],[7,8,9],[10,11,12]];const rows=orthogonalL9(f);assert.equal(rows.length,9);coverage(rows,f,true);assert.throws(()=>orthogonalL9([[1],[2]]));});
test('L18 mixed-level array has exact strength-2 balance across all 28 column pairs',()=>{
  const two=['light','dark'];
  const three=Array.from({length:7},(_,i)=>[`f${i}_0`,`f${i}_1`,`f${i}_2`]);
  const full=orthogonalL18(two,three);
  assert.equal(full.length,18);
  const allFactors=[two,...three];
  for(let i=0;i<allFactors.length;i++){
    for(let j=i+1;j<allFactors.length;j++){
      const expected=i===0?3:2;
      for(const a of allFactors[i]){
        for(const b of allFactors[j]){
          const count=full.filter(r=>r[i]===a&&r[j]===b).length;
          assert.equal(count,expected,`pair (${i}:${a},${j}:${b}) count=${count}`);
        }
      }
    }
  }
  const subset=orthogonalL18(two,three.slice(0,3));
  assert.equal(subset.length,18);
  assert.equal(subset[0].length,4);
  coverage(subset,[two,...three.slice(0,3)]);
  assert.throws(()=>orthogonalL18(['only-one'],three));
  assert.throws(()=>orthogonalL18(['dup','dup'],three));
  assert.throws(()=>orthogonalL18(two,[]));
  assert.throws(()=>orthogonalL18(two,[...three,['x','y','z']]));
  assert.throws(()=>orthogonalL18(two,[['a','a','b']]));
});
test('mixed-level pairwise coverage',()=>{const f=[[1,2],[4,5,6],[7,8,9],[10,11]];const rows=pairwise(f);coverage(rows,f);assert.deepEqual(rows,pairwise(f));assert.ok(rows.length<36);assert.throws(()=>pairwise([[1]]));assert.throws(()=>pairwise([[1,1],[2]]));assert.throws(()=>pairwise([Array.from({length:101},(_,i)=>i),Array.from({length:100},(_,i)=>i)]));});
