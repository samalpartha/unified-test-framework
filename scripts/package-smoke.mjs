import {mkdtempSync,rmSync,readFileSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
const temp=mkdtempSync(join(tmpdir(),'unified-quality-package-'));
const npm=process.platform==='win32'?'npm.cmd':'npm';
const run=(cmd,args,cwd)=>{const r=spawnSync(cmd,args,{cwd,encoding:'utf8',shell:process.platform==='win32'&&cmd.endsWith('.cmd')});if(r.status!==0)throw Error(r.stderr||r.stdout);return r.stdout;};
try{
  const packed=JSON.parse(run(npm,['pack','--json','--pack-destination',temp,resolve('packages/quality-core')],process.cwd()));
  assert.equal(packed.length,1);
  writeFileSync(join(temp,'package.json'),'{"private":true,"type":"module"}');
  run(npm,['install','--ignore-scripts','--offline',join(temp,packed[0].filename)],temp);
  assert.equal(run(process.execPath,['--input-type=module','-e',"import {reconcile, healthcareAccessDecision,openDurableOutbox,classifyFhirValidation,assessSyntheticPatientSearch,verifyReleaseAttestation} from '@unified-test-framework/quality-core'; const queue=openDurableOutbox(':memory:'); console.log(reconcile([],[]).ok && healthcareAccessDecision({}).allowed === false && queue.counts().pending===0 && classifyFhirValidation({httpStatus:503}).verdict==='blocked' && assessSyntheticPatientSearch({},{patient:'TEST-P',resource:'Patient'}).ok===false && typeof verifyReleaseAttestation==='function'); queue.close()"],temp).trim(),'true');
  assert.match(run(process.execPath,[join(temp,'node_modules/@unified-test-framework/quality-core/cli.mjs'),'--help'],temp),/unified-quality/);
  const packageJson=JSON.parse(readFileSync(join(temp,'node_modules/@unified-test-framework/quality-core/package.json'),'utf8'));
  assert.equal(packageJson.version,'0.1.0');console.log('Packed package installed, imported and CLI started successfully');
}finally{rmSync(temp,{recursive:true,force:true});}
