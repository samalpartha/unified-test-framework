import {spawnSync} from 'node:child_process';
import {mkdirSync,readFileSync,readdirSync,rmSync,writeFileSync,existsSync} from 'node:fs';
import {resolve,join} from 'node:path';
import v8toIstanbul from 'v8-to-istanbul';
import coverageLib from 'istanbul-lib-coverage';
import reportLib from 'istanbul-lib-report';
import reports from 'istanbul-reports';
import {writeResult} from './allure-result.mjs';
const started=Date.now(),root=resolve('artifacts/coverage'),browserDir=join(root,'browser-raw');
const thresholds={lines:85,statements:85,functions:80,branches:70};
const metrics=['lines','statements','functions','branches'];
const run=(command,args,env=process.env)=>spawnSync(command,args,{stdio:'inherit',env,shell:process.platform==='win32'}).status??1;
const npm=process.platform==='win32'?'npm.cmd':'npm',c8=process.platform==='win32'?join('node_modules','.bin','c8.cmd'):join('node_modules','.bin','c8');
const common=(dir,includes)=>['--all','--reporter=text','--reporter=lcov','--reporter=json-summary','--reporter=html','--reports-dir='+dir,'--temp-directory='+join(dir,'tmp'),...includes.map(p=>'--include='+p),'--extension=.mjs','--extension=.ts','--per-file','--check-coverage',...metrics.map(m=>'--'+m+'='+thresholds[m])];
function summary(dir) { return JSON.parse(readFileSync(join(dir,'coverage-summary.json'),'utf8')); }
function checkSummary(data,expected) {
  for(const name of expected){
    const entry=Object.entries(data).find(([k])=>k!== 'total' && k.replaceAll('\\','/').endsWith('/'+name))?.[1];
    if(!entry)return false;
    if(metrics.some(m=>!entry[m]||entry[m].total===0||entry[m].pct<thresholds[m]))return false;
  }
  return true;
}
async function browserReport(){
  const source=readFileSync('demo/app.js','utf8'),map=coverageLib.createCoverageMap({});
  if(!existsSync(browserDir)) throw Error('No Chromium coverage files');
  let entries=0;
  for(const file of readdirSync(browserDir).filter(x=>x.endsWith('.json'))){
    const raw=JSON.parse(readFileSync(join(browserDir,file),'utf8'));
    for(const e of raw.entries){
      if(e.source!==source) throw Error('Browser coverage source does not match demo/app.js');
      const converter=v8toIstanbul(resolve('demo/app.js'),0,{source});
      await converter.load();converter.applyCoverage(e.functions);map.merge(converter.toIstanbul());entries++;
    }
  }
  if(!entries||map.files().length!==1)throw Error('No actual Task Lab browser coverage collected');
  const dir=join(root,'browser');
  const context=reportLib.createContext({dir,coverageMap:map});
  for(const name of ['text','html','lcovonly','json-summary']) reports.create(name).execute(context);
  return {entries,summary:summary(dir)};
}
rmSync(root,{recursive:true,force:true});mkdirSync(root,{recursive:true});
const scopes={
  unit:[
    'demo/domain.mjs',
    'demo/experiment.mjs',
    'demo/auth.mjs',
    'src/design/techniques.ts',
    'src/sdd/spec.ts',
    'scripts/allure-result.mjs',
    'src/api/openapi-validator.ts',
    'src/api/schema-fuzzer.ts',
    'src/config/cloud-grid.ts',
    'src/config/viewports.ts',
    'src/data/etl-pipeline.ts',
    'src/data/presets.ts',
    'src/data/roles.ts',
    'src/observability/otlp-exporter.ts',
    'src/quality/ai-eval.ts',
    'src/quality/feature-flags.ts',
    'src/quality/flake-tracker.ts',
    'src/quality/impact-mapper.ts',
    'src/security/redactor.ts',
    'src/web/locator-registry.ts',
    'src/web/visual-diff.ts',
  ],
  server:['demo/server.mjs','demo/domain.mjs','demo/experiment.mjs','demo/healthcare.mjs'],
  browser:['demo/app.js']
};
const result={thresholds,scopes,results:{}};
const unitDir=join(root,'unit'),serverDir=join(root,'server');
for(const [name,dir,command,includes] of [['unit',unitDir,'test:unit',scopes.unit],['server',serverDir,'test',scopes.server]]){
  const env={...process.env};
  if(name==='server'){env.BROWSER_COVERAGE_DIR=browserDir;env.EXECUTION_REPORT='artifacts/execution.json';rmSync(env.EXECUTION_REPORT,{force:true});}
  const status=run(c8,[...common(dir,includes),npm,'run',command],env);
  try{const data=summary(dir);result.results[name]={exitStatus:status,summary:data,gate:status===0&&checkSummary(data,includes)};}
  catch(error){result.results[name]={exitStatus:status,error:String(error),gate:false};}
  rmSync(join(dir,'tmp'),{recursive:true,force:true});
}
try{const data=await browserReport();result.results.browser={...data,gate:checkSummary(data.summary,scopes.browser)};}
catch(error){result.results.browser={error:String(error),gate:false};}
result.gate=Object.values(result.results).every(r=>r.gate);
writeFileSync(join(root,'quality-gate.json'),JSON.stringify(result,null,2));
writeResult('allure-results/code-coverage',{name:'Scoped code coverage quality gate',status:result.gate?'passed':'failed',message:result.gate?'All scoped code coverage thresholds met':'Missing coverage, test failure or threshold breach',started,attachment:result,tag:'coverage'});
console.log(JSON.stringify(Object.fromEntries(Object.entries(result.results).map(([name,r])=>[name,{gate:r.gate,total:r.summary?.total,error:r.error}])),null,2));
if(!result.gate)process.exitCode=1;
