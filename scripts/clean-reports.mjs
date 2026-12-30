import {rmSync} from 'node:fs';
for(const dir of ['allure-results','allure-report','playwright-report','mobilewright-report','test-results','artifacts','reports/mutation'])rmSync(dir,{recursive:true,force:true});
