import {spawnSync} from 'node:child_process';
import {readFileSync,rmSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {verifyEnterpriseEvidence} from '../packages/quality-core/index.mjs';
const file='artifacts/enterprise/requirement-report.json';
const manifestFile='artifacts/enterprise/evidence-manifest.json';
rmSync(file,{force:true});rmSync(manifestFile,{force:true});
const ci=process.env.GITHUB_ACTIONS==='true';
const context=ci?{revision:process.env.GITHUB_SHA,environment:'github-actions',
  runId:process.env.GITHUB_RUN_ID+':'+process.env.GITHUB_RUN_ATTEMPT}:
  {revision:'0'.repeat(40),environment:'local-synthetic',runId:randomUUID()};
if(ci&&(!/^[a-f0-9]{40}$/.test(context.revision??'')||!/^\d+:\d+$/.test(context.runId))){
  console.error('Enterprise evidence context missing CI revision or run identifier');
  process.exit(1);
}
const child=spawnSync(process.execPath,['--test','--test-reporter=./scripts/enterprise-reporter.mjs','tests/enterprise/*.test.mjs'],
  {stdio:'inherit',timeout:120000,env:{...process.env,UQ_EVIDENCE_CONTEXT:JSON.stringify(context)}});
let gate=false;
try{
  gate=verifyEnterpriseEvidence({catalog:JSON.parse(readFileSync('specs/enterprise/catalog.json','utf8')),
    reportText:readFileSync(file,'utf8'),manifest:JSON.parse(readFileSync(manifestFile,'utf8')),context,now:Date.now()});
}catch{}
console.log(JSON.stringify({enterpriseArtifactGate:gate,runnerPassed:child.status===0,environment:context.environment}));
if(child.status!==0||!gate)process.exitCode=1;
