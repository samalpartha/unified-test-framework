export default {
  mutate: [
    'src/design/techniques.ts',
    'src/api/openapi-validator.ts',
    'src/quality/flake-tracker.ts',
    'src/data/roles.ts',
    'scripts/secret-scan.mjs',
  ],
  ignorePatterns: ['/.env', '/artifacts', '/allure-results', '/allure-report', '/playwright-report', '/mobilewright-report', '/test-results', '/docs/demo'],
  testRunner: 'command',
  commandRunner: {
    command:
      'node --experimental-strip-types --test tests/unit/domain.test.mjs tests/unit/hygiene-and-grid.test.mjs tests/unit/quality-intelligence.test.mjs tests/unit/world-class-core.test.mjs',
  },
  coverageAnalysis: 'off',
  reporters: ['clear-text', 'json', 'html'],
  jsonReporter: { fileName: 'reports/mutation/oracles-mutation.json' },
  htmlReporter: { fileName: 'reports/mutation/oracles.html' },
  thresholds: { high: 85, low: 75, break: 75 },
  concurrency: 4,
  timeoutMS: 10000,
  tempDirName: '.stryker-tmp-oracles',
  cleanTempDir: true,
};
