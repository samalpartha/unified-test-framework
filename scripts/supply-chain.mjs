import {spawnSync} from 'node:child_process';
import {mkdirSync,writeFileSync} from 'node:fs';
import {writeResult} from './allure-result.mjs';
const started=Date.now(),dir='artifacts/supply-chain',npm=process.platform==='win32'?'npm.cmd':'npm';
mkdirSync(dir,{recursive:true});
function call(args){return spawnSync(npm,args,{encoding:'utf8',maxBuffer:20*1024*1024,shell:process.platform==='win32'});}
let audit,sbom,gate=false,message;
try{
  const r=call(['audit','--audit-level=high','--json']);
  audit=JSON.parse(r.stdout);writeFileSync(dir+'/npm-audit.json',JSON.stringify(audit,null,2));
  const s=call(['sbom','--sbom-format=cyclonedx','--package-lock-only']);
  sbom=JSON.parse(s.stdout);writeFileSync(dir+'/sbom.cdx.json',JSON.stringify(sbom,null,2));
  const counts=audit.metadata?.vulnerabilities;
  gate=r.status===0&&s.status===0&&counts&&Number.isInteger(counts.high)&&Number.isInteger(counts.critical)&&counts.high===0&&counts.critical===0&&sbom.bomFormat==='CycloneDX'&&Array.isArray(sbom.components)&&sbom.components.length>0;
  message=gate?'No high/critical audit findings; moderate/low findings still require review':'Audit or SBOM gate failed';
}catch(error){message=String(error);}
writeResult('allure-results/supply-chain',{name:'Dependency audit and SBOM gate',status:gate?'passed':'failed',message,started,attachment:{audit: audit?.metadata?.vulnerabilities,componentCount:sbom?.components?.length,gate},tag:'supply-chain'});
console.log(message,audit?.metadata?.vulnerabilities);
if(!gate)process.exitCode=1;
