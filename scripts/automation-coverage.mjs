import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {writeResult} from './allure-result.mjs';

/** Only a clean, unhealed expected pass counts. Missing, skipped, malformed, failed, healed, and flaky evidence never earns credit. */
export function cleanPass(t) {
  const healed = Array.isArray(t.annotations) && t.annotations.some(a => a.type === 'locator-healed');
  return !healed && t.expectedStatus==='passed' && t.outcome==='expected' && Array.isArray(t.attempts) &&
    t.attempts.length===1 && t.attempts[0].retry===0 && t.attempts[0].status==='passed';
}
export function evaluateCoverage(plan, scenarios, execution, projects) {
  if(!execution || execution.version!==1 || !Array.isArray(execution.tests) || !Array.isArray(execution.errors)) throw Error('Invalid or missing execution report');
  if(!Array.isArray(projects)||!projects.length||new Set(projects).size!==projects.length||projects.some(p=>!Object.hasOwn(plan,p))) throw Error('Invalid coverage scope');
  const tests=execution.tests.filter(t=>projects.includes(t.project));
  if(tests.some(t=>typeof t.id!=='string'||!Array.isArray(t.tags)||!Array.isArray(t.annotations)||!Array.isArray(t.attempts))) throw Error('Malformed execution test');
  if(new Set(tests.map(t=>t.id)).size!==tests.length) throw Error('Duplicate execution test IDs');
  const requirements=scenarios.filter(s=>projects.includes(s.channel)).map(s=>{
    const matched=tests.filter(t=>t.project===s.channel&&t.title.startsWith(s.id+' ')&&t.annotations.some(a=>a.type==='requirement'&&a.description===s.requirement));
    return {id:s.id,requirement:s.requirement,project:s.channel,matched:matched.map(t=>t.id),passed:matched.length===1&&cleanPass(matched[0])};
  });
  const techniques=projects.flatMap(project=>Object.entries(plan[project]).map(([tag,minimum])=>{
    if(!Number.isSafeInteger(minimum)||minimum<1)throw Error('Invalid minimum for '+tag);
    const matched=tests.filter(t=>t.project===project&&t.tags.includes(tag));
    const passed=matched.filter(cleanPass).length;
    return {project,tag,minimum,discovered:matched.length,passed,met:passed>=minimum};
  }));
  const stats={discovered:tests.length,passed:tests.filter(cleanPass).length,
    flaky:tests.filter(t=>t.outcome==='flaky').length,notRun:tests.filter(t=>!t.attempts.length).length,
    skipped:tests.filter(t=>t.attempts.length&&t.attempts.every(a=>a.status==='skipped')).length};
  const cleanRun=execution.status==='passed'&&!execution.errors.length&&tests.length>0&&stats.passed===tests.length;
  const required=requirements.length, verified=requirements.filter(r=>r.passed).length;
  const requiredRequirements=[...new Set(requirements.map(r=>r.requirement))];
  const verifiedRequirements=requiredRequirements.filter(id=>requirements.filter(r=>r.requirement===id).every(r=>r.passed));
  return {projects,stats,scenarioCoverage:{verified,required,pct:required?100*verified/required:null},
    requirementCoverage:{verified:verifiedRequirements.length,required:requiredRequirements.length,pct:requiredRequirements.length?100*verifiedRequirements.length/requiredRequirements.length:null},
    requirements,techniques,cleanRun,gate:cleanRun&&required>0&&verified===required&&techniques.length>0&&techniques.every(r=>r.met)};
}
async function main() {
  const started=Date.now(), projects=process.argv.slice(2);
  let report;
  try {
    const plan=JSON.parse(readFileSync('specs/coverage-plan.json','utf8'));
    const execution=JSON.parse(readFileSync(process.env.EXECUTION_REPORT||'artifacts/execution.json','utf8'));
    const {loadSpecs}=await import('../src/sdd/spec.ts');
    report=evaluateCoverage(plan,loadSpecs(),execution,projects);
  } catch(error) { report={gate:false,error:String(error),projects}; }
  mkdirSync('artifacts',{recursive:true});
  writeFileSync('artifacts/automation-coverage.json',JSON.stringify(report,null,2));
  writeResult('allure-results/automation-coverage',{name:'Automation and requirement coverage: '+projects.join(', '),status:report.gate?'passed':'failed',message:report.gate?'Coverage targets verified from clean executions':'Coverage gate not met; inspect evidence',started,attachment:report,tag:'coverage'});
  console.log(JSON.stringify(report,null,2));
  if(!report.gate)process.exitCode=1;
}
if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href)await main();
