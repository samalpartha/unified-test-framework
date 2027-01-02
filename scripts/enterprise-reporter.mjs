import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {qualityReport} from '../packages/quality-core/index.mjs';
import {writeResult} from './allure-result.mjs';
export default async function* reporter(source){
  const catalog=JSON.parse(readFileSync('specs/enterprise/catalog.json','utf8'));
  const context=JSON.parse(process.env.UQ_EVIDENCE_CONTEXT??'null');
  const byName=new Map(catalog.map(t=>[t.title,t]));
  const observed=[];let summaryCount=0,runnerPassed=true,unexpected=[];
  for await(const event of source){
    if(event.type==='test:summary'){summaryCount++;runnerPassed&&=event.data.success===true;}
    if(event.type!=='test:pass'&&event.type!=='test:fail')continue;
    const d=event.data,t=byName.get(d.name);
    if(!t){if(event.type==='test:fail')unexpected.push(d.name);continue;}
    const status=d.skip||d.todo?'skipped':event.type==='test:pass'?'passed':'failed';
    observed.push({id:t.id,status});
    writeResult('allure-results/enterprise',{name:t.id+' '+t.title,status,started:Date.now()-(d.details?.duration_ms??0),attachment:{requirement:t.requirement,durationMs:d.details?.duration_ms,status},tag:'enterprise'});
    yield t.id+' '+status+' '+t.title+'\n';
  }
  let report;
  try{report=qualityReport(catalog,observed);}catch(error){report={ok:false,error:String(error)};}
  report.runnerPassed=runnerPassed&&summaryCount>0&&unexpected.length===0;
  report.ok=report.ok&&report.runnerPassed;
  report.unexpected=unexpected;
  mkdirSync('artifacts/enterprise',{recursive:true});
  report.context=context;
  report.observedAt=Date.now();
  const reportText=JSON.stringify(report,null,2);
  writeFileSync('artifacts/enterprise/requirement-report.json',reportText);
  if(context)writeFileSync('artifacts/enterprise/evidence-manifest.json',JSON.stringify({id:'enterprise',revision:context.revision,
    environment:context.environment,runId:context.runId,observedAt:report.observedAt,status:report.ok?'passed':'failed',
    flaky:false,sha256:createHash('sha256').update(reportText).digest('hex')},null,2));
  writeResult('allure-results/enterprise',{name:'Enterprise specification evidence gate',status:report.ok?'passed':'failed',started:Date.now(),attachment:report,tag:'enterprise'});
  yield JSON.stringify({gate:report.ok,passed:report.passed,total:report.total})+'\n';
}
