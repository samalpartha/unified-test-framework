import {loadSpecs} from '../src/sdd/spec.ts';
import {mkdirSync,writeFileSync} from 'node:fs';
const scenarios=loadSpecs();
mkdirSync('artifacts',{recursive:true});
writeFileSync('artifacts/traceability.json',JSON.stringify({requirements:[...new Set(scenarios.map(s=>s.requirement))],scenarios:scenarios.map(({id,requirement,channel,title,tags,steps})=>({id,requirement,channel,title,tags,stepCount:steps.length}))},null,2));
console.log('Validated '+scenarios.length+' SDD scenarios; static traceability written to artifacts/traceability.json (not execution results)');
