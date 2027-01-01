import {defineConfig,devices} from '@playwright/test';
import {env} from './src/config/env';
import {resolveCloudGridConfig,resolveVideoMode} from './src/config/cloud-grid';
const port=Number(process.env.DEMO_PORT||4173);
const local='http://127.0.0.1:'+port;
const browser=process.env.BROWSER_EXECUTABLE ? {launchOptions:{executablePath:process.env.BROWSER_EXECUTABLE,args:['--no-sandbox']}} : {};
const video=resolveVideoMode(process.env.RECORD_VIDEO);
const cloudConnect=(name:'Chrome'|'pw-firefox'|'pw-webkit')=>{
  const grid=resolveCloudGridConfig(process.env,name);
  return grid ? {connectOptions:{wsEndpoint:grid.wsEndpoint}} : {};
};
export default defineConfig({
  testDir:'./tests',fullyParallel:true,forbidOnly:!!process.env.CI,retries:process.env.CI?1:0,
  failOnFlakyTests:!!process.env.CI,workers:process.env.CI?2:2,
  reporter:[
    ['./src/reporters/execution.ts'],
    ['list'],
    ['html',{open:'never'}],
    ['junit',{outputFile:process.env.JUNIT_OUTPUT_FILE||'artifacts/junit-results.xml'}],
    ['allure-playwright',{resultsDir:process.env.ALLURE_RESULTS_DIR||'allure-results/web-api',detail:true}],
  ],
  use:{trace:'retain-on-failure',screenshot:'only-on-failure',video},
  metadata:{environment:env.environment},
  webServer:{command:'node demo/server.mjs',url:local+'/health',reuseExistingServer:false,timeout:20000,gracefulShutdown:{signal:'SIGTERM',timeout:5000}},
  projects:[
    {name:'web',testDir:'./tests/local-web',use:{...devices['Desktop Chrome'],baseURL:local,...browser,...cloudConnect('Chrome')}},
    {name:'api',testDir:'./tests/local-api',use:{baseURL:local}},
    {name:'public-web',testDir:'./tests/web',use:{...devices['Desktop Chrome'],baseURL:env.web.baseURL,...browser,...cloudConnect('Chrome')}},
    {name:'public-api',testDir:'./tests/api',use:{baseURL:env.api.baseURL}},
    {name:'firefox',testDir:'./tests/local-web',use:{...devices['Desktop Firefox'],baseURL:local,...cloudConnect('pw-firefox')}},
    {name:'webkit',testDir:'./tests/local-web',use:{...devices['Desktop Safari'],baseURL:local,...cloudConnect('pw-webkit')}},
    {name:'mobile-web',testDir:'./tests/local-web',use:{...devices['Pixel 7'],baseURL:local,...browser,...cloudConnect('Chrome')}}
  ]
});
