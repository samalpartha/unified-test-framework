import {spawnSync} from 'node:child_process';
import {readFileSync,rmSync} from 'node:fs';
const file='artifacts/enterprise/requirement-report.json';
rmSync(file,{force:true});
const child=spawnSync(process.execPath,['--test','--test-reporter=./scripts/enterprise-reporter.mjs','tests/enterprise/*.test.mjs'],{stdio:'inherit',timeout:120000});
let gate=false;
try{gate=JSON.parse(readFileSync(file,'utf8')).ok===true;}catch{}
if(child.status!==0||!gate)process.exitCode=1;
