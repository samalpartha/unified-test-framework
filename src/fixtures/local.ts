import {test as base,expect} from '@playwright/test';
import {randomUUID} from 'node:crypto';
export const test=base.extend<{session:string;headers:Record<string,string>}>({
  session:async({},use)=>{await use(randomUUID());},
  headers:async({session},use)=>{await use({'X-Test-Session':session});}
});
export {expect};
