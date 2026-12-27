import {existsSync,readFileSync,appendFileSync} from 'node:fs';
const lines=['## Coverage evidence','', '| Scope | Lines | Branches | Functions | Statements | Gate |','|---|---:|---:|---:|---:|---|'];
const code='artifacts/coverage/quality-gate.json';
if(existsSync(code)){
  const data=JSON.parse(readFileSync(code,'utf8'));
  for(const [name,r] of Object.entries(data.results)){
    const pct=m=>typeof r.summary?.total?.[m]?.pct==='number'?r.summary.total[m].pct+'%':'Not measured';
    lines.push('| '+name+' | '+pct('lines')+' | '+pct('branches')+' | '+pct('functions')+' | '+pct('statements')+' | '+(r.gate?'PASS':'FAIL')+' |');
  }
}else lines.push('| Code coverage | Not measured | Not measured | Not measured | Not measured | unavailable |');
const automation='artifacts/automation-coverage.json';
if(existsSync(automation)){
  const a=JSON.parse(readFileSync(automation,'utf8'));
  lines.push('', 'Automation coverage gate: '+(a.gate?'PASS':'FAIL'));
  if(a.scenarioCoverage)lines.push('Verified scenarios: '+a.scenarioCoverage.verified+'/'+a.scenarioCoverage.required+'; clean executions: '+a.stats.passed+'/'+a.stats.discovered+'; flaky: '+a.stats.flaky+'; skipped: '+a.stats.skipped);
}else lines.push('', 'Automation coverage not measured.');
const text=lines.join('\n')+'\n';console.log(text);
if(process.env.GITHUB_STEP_SUMMARY)appendFileSync(process.env.GITHUB_STEP_SUMMARY,text);
