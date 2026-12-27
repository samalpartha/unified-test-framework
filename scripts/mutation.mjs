import {spawnSync} from 'node:child_process';
import {readFileSync,rmSync} from 'node:fs';
import {writeResult} from './allure-result.mjs';
const started=Date.now();let exit=1,report,message;
try{
  rmSync('reports/mutation',{recursive:true,force:true});
  const cmd=process.platform==='win32'?'stryker.cmd':'stryker';
  const child=spawnSync(cmd,['run'],{stdio:'inherit',shell:process.platform==='win32'});
  if(child.error)throw child.error;
  exit=child.status??1;
  report=JSON.parse(readFileSync('reports/mutation/mutation.json','utf8'));
  const mutants=Object.values(report.files).flatMap(f=>f.mutants);
  if(!mutants.length){exit=1;message='No mutants were evaluated';}
  else if(mutants.some(m=>['RuntimeError','CompileError','Pending','Ignored'].includes(m.status))){exit=1;message='Mutation report has errored or unevaluated mutants';}
  if(exit!==0&&!message)message='Stryker quality gate failed';
}catch(e){exit=1;message=String(e);console.error(message);}
finally{writeResult('allure-results/mutation',{name:'Stryker domain mutation quality gate',status:exit===0?'passed':'failed',message,started,attachment:report,tag:'mutation'});}
process.exitCode=exit;
