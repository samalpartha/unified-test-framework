import {spawnSync} from 'node:child_process';
const child=spawnSync(process.execPath,['node_modules/@playwright/test/cli.js','test','-c','playwright.config.ts','--project=public-web','--project=public-api','--workers=1',...process.argv.slice(2)],{stdio:'inherit',env:{...process.env,ALLURE_RESULTS_DIR:process.env.ALLURE_RESULTS_DIR||'allure-results/public'}});
process.exitCode=child.status??1;
