import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readdirSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {writeResult} from '../../scripts/allure-result.mjs';
test('Allure converter records failure status and raw evidence',()=>{
 const dir=mkdtempSync(join(tmpdir(),'unified-result-'));
 try{writeResult(dir,{name:'quality gate',status:'failed',message:'threshold exceeded',started:Date.now(),attachment:{score:50},tag:'mutation'});
  const files=readdirSync(dir); const result=JSON.parse(readFileSync(join(dir,files.find(x=>x.endsWith('-result.json'))),'utf8'));
  assert.equal(result.status,'failed');assert.equal(result.statusDetails.message,'threshold exceeded');assert.equal(JSON.parse(readFileSync(join(dir,result.attachments[0].source),'utf8')).score,50);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
