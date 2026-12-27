#!/usr/bin/env node
import {readFileSync} from 'node:fs';
import {selectTests,validateCatalog,qualityReport,benchmarkSelection} from './index.mjs';
const json=path=>JSON.parse(readFileSync(path,'utf8'));
try{
  const [command,file,...args]=process.argv.slice(2);
  if(!command||command==='--help'){console.log('unified-quality validate|plan|report|benchmark <catalog.json> [changed paths or results file]');}
  else{
    const catalog=json(file);let result;
    if(command==='validate')result={valid:!!validateCatalog(catalog),tests:catalog.length};
    else if(command==='plan')result=selectTests(catalog,args);
    else if(command==='report')result=qualityReport(catalog,json(args[0]));
    else if(command==='benchmark')result=benchmarkSelection(catalog,json(args[0]));
    else throw Error('Unknown command '+command);
    console.log(JSON.stringify(result,null,2));
    if(result.ok===false)process.exitCode=1;
  }
}catch(error){console.error(error.message);process.exitCode=1;}
