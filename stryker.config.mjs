export default {
  mutate:['demo/domain.mjs'],
  ignorePatterns:['/.env','/artifacts','/allure-results','/allure-report','/playwright-report','/mobilewright-report','/test-results','/docs/demo'],
  testRunner:'command',
  commandRunner:{command:'npm run test:unit'},
  coverageAnalysis:'off',
  reporters:['clear-text','json','html'],
  thresholds:{high:90,low:80,break:80},
  concurrency:2,
  timeoutMS:15000,
  tempDirName:'.stryker-tmp',
  cleanTempDir:true
};
