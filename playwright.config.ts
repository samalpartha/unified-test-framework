import {defineConfig,devices} from '@playwright/test';
import {env} from './src/config/env';
const port=Number(process.env.DEMO_PORT||4173);
const local='http://127.0.0.1:'+port;
const browser=process.env.BROWSER_EXECUTABLE ? {launchOptions:{executablePath:process.env.BROWSER_EXECUTABLE,args:['--no-sandbox']}} : {};
export default defineConfig({
  testDir:'./tests',fullyParallel:true,forbidOnly:!!process.env.CI,retries:process.env.CI?1:0,
  failOnFlakyTests:!!process.env.CI,workers:process.env.CI?2:2,
  reporter:[['./src/reporters/execution.ts'],['list'],['html',{open:'never'}],['allure-playwright',{resultsDir:process.env.ALLURE_RESULTS_DIR||'allure-results/web-api',detail:true}]],
  use:{trace:'retain-on-failure',screenshot:'only-on-failure'},
  metadata:{environment:env.environment},
  webServer:{command:'node demo/server.mjs',url:local+'/health',reuseExistingServer:false,timeout:20000,gracefulShutdown:{signal:'SIGTERM',timeout:5000}},
  projects:[
    {name:'web',testDir:'./tests/local-web',use:{...devices['Desktop Chrome'],baseURL:local,...browser}},
    {name:'api',testDir:'./tests/local-api',use:{baseURL:local}},
    {name:'public-web',testDir:'./tests/web',use:{...devices['Desktop Chrome'],baseURL:env.web.baseURL,...browser}},
    {name:'public-api',testDir:'./tests/api',use:{baseURL:env.api.baseURL}},
    {name:'firefox',testDir:'./tests/local-web',use:{...devices['Desktop Firefox'],baseURL:local}},
    {name:'webkit',testDir:'./tests/local-web',use:{...devices['Desktop Safari'],baseURL:local}},
    {name:'mobile-web',testDir:'./tests/local-web',use:{...devices['Pixel 7'],baseURL:local,...browser}}
  ]
});
