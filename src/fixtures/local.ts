import {test as base,expect} from '@playwright/test';
import {randomUUID} from 'node:crypto';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {assertApiPreconditions,verifyApiPreconditions,type ApiPrecondition,type HybridGateReport} from '../api/hybrid-gate';

export interface HybridGateFixture {
  verify(checks: readonly ApiPrecondition[], options?: {concurrency?: number}): Promise<HybridGateReport>;
  assert(checks: readonly ApiPrecondition[], options?: {concurrency?: number}): Promise<HybridGateReport>;
}

export const test=base.extend<{session:string;headers:Record<string,string>;hybridGate:HybridGateFixture}>({
  session:async({},use)=>{await use(randomUUID());},
  headers:async({session},use)=>{await use({'X-Test-Session':session});},
  hybridGate:async({request,headers},use,info)=>{
    await use({
      verify:(checks,options)=>verifyApiPreconditions(request,checks,{defaultHeaders:headers,testInfo:info,...options}),
      assert:(checks,options)=>assertApiPreconditions(request,checks,{defaultHeaders:headers,testInfo:info,...options}),
    });
  },
  page:async({page,browserName,baseURL},use,info)=>{
    const dir=process.env.BROWSER_COVERAGE_DIR;
    if(!dir || browserName!=='chromium' || info.project.name!=='web'){await use(page);return;}
    await page.coverage.startJSCoverage({resetOnNavigation:false});
    try {await use(page);} finally {
      const entries=(await page.coverage.stopJSCoverage()).filter(e=>e.url===new URL('/app.js',baseURL).href);
      mkdirSync(dir,{recursive:true});
      writeFileSync(join(dir,randomUUID()+'.json'),JSON.stringify({testId:info.testId,retry:info.retry,entries}));
    }
  }
});
export {expect};
