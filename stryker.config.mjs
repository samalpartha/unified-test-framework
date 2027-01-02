export default {
  mutate: ['demo/domain.mjs', 'demo/experiment.mjs'],
  ignorePatterns: ['/.env', '/artifacts', '/allure-results', '/allure-report', '/playwright-report', '/mobilewright-report', '/test-results', '/docs/demo'],
  testRunner: 'command',
  commandRunner: { command: 'node --experimental-strip-types --test tests/unit/domain.test.mjs tests/unit/experiment.test.mjs' },
  coverageAnalysis: 'off',
  reporters: ['clear-text', 'json', 'html'],
  thresholds: { high: 90, low: 80, break: 80 },
  concurrency: 4,
  timeoutMS: 10000,
  tempDirName: '.stryker-tmp',
  cleanTempDir: true,
};
