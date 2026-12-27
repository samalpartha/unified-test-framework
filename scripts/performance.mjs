import 'dotenv/config';
import {spawn,spawnSync} from 'node:child_process';
import {mkdirSync,readFileSync,rmSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
import {writeResult} from './allure-result.mjs';
const profile=process.env.K6_PROFILE||'smoke';
if(!['smoke','load','spike','stress','soak'].includes(profile))throw Error('Invalid K6_PROFILE');
if(process.env.K6_BASE_URL)throw Error('Runner starts its own loopback app. Do not override K6_BASE_URL.');
mkdirSync('artifacts',{recursive:true});rmSync('artifacts/k6-summary.json',{force:true});
const started=Date.now();let server;let exit=1,summary,message;
try{
  const port=Number(process.env.DEMO_PORT||4173);
  if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Invalid DEMO_PORT');
  const base='http://127.0.0.1:'+port;
  server=spawn(process.execPath,['demo/server.mjs'],{stdio:'inherit',env:{...process.env,DEMO_PORT:String(port)}});
  let ready=false;
  for(let i=0;i<50;i++){if(server.exitCode!==null)throw Error('Local demo server exited');try{const r=await fetch(base+'/health');if(r.ok){ready=true;break;}}catch{}await delay(100);}
  if(!ready)throw Error('Local demo not ready');
  await delay(200);if(server.exitCode!==null)throw Error('Could not own loopback server');
  const child=spawnSync('k6',['run','performance/load.js'],{stdio:'inherit',env:{...process.env,K6_BASE_URL:base,K6_PROFILE:profile},timeout:120000});
  if(child.error)throw child.error;
  exit=child.status??1;
  summary=JSON.parse(readFileSync('artifacts/k6-summary.json','utf8'));
  const thresholds=Object.values(summary.metrics??{}).flatMap(m=>Object.values(m.thresholds??{}));
  if(!thresholds.length || thresholds.some(t=>t.ok!==true)){exit=1;message='Missing or failed k6 thresholds';}
  if(exit!==0&&!message)message='k6 returned nonzero exit status';
}catch(e){exit=1;message=String(e);console.error(message);}
finally{if(server)server.kill();writeResult('allure-results/performance',{name:'k6 '+profile,status:exit===0?'passed':'failed',message,started,attachment:summary,tag:'performance'});}
process.exitCode=exit;
