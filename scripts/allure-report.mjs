import {existsSync,readdirSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
const root='allure-results';
const dirs=existsSync(root)?readdirSync(root,{withFileTypes:true}).filter(d=>d.isDirectory()).map(d=>root+'/'+d.name).filter(d=>readdirSync(d).some(f=>f.endsWith('-result.json'))):[];
if(!dirs.length){console.error('No Allure result files. Run a test suite first.');process.exit(1);}
const bin=process.platform==='win32'?'allure.cmd':'allure';
const child=spawnSync(bin,['generate',...dirs,'--clean','-o','allure-report'],{stdio:'inherit',shell:process.platform==='win32'});
process.exitCode=child.status??1;
