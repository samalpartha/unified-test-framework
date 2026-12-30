// Run an explicitly selected owned-environment check and preserve an honest status in Allure.
import {spawnSync} from 'node:child_process';
import {mkdirSync,writeFileSync} from 'node:fs';
import {writeResult} from './allure-result.mjs';
const mode=process.argv[2],started=Date.now();
const definitions={
  infrastructure:{command:process.execPath,args:['--test','tests/infrastructure/*.test.mjs'],name:'PostgreSQL and Kafka integration',timeout:180000},
  zap:{command:'bash',args:['scripts/zap-local.sh'],name:'ZAP passive baseline (warnings recorded)',timeout:600000}
};
const def=definitions[mode];
if(!def)throw Error('Unsupported external evidence mode');
const r=spawnSync(def.command,def.args,{encoding:'utf8',timeout:def.timeout,maxBuffer:8*1024*1024});
const status=r.status===0?'passed':'failed';
const dir='artifacts/'+mode;mkdirSync(dir,{recursive:true});
writeFileSync(dir+'/execution.log',(r.stdout??'')+'\n'+(r.stderr??'')+'\n'+(r.error?.message??''));
console.log(r.stdout??'');console.error(r.stderr??'');
writeResult('allure-results/'+mode,{name:def.name,status,started,attachment:{exitCode:r.status,signal:r.signal,error:r.error?.message,log:dir+'/execution.log'},tag:mode});
if(status!=='passed')process.exitCode=1;
