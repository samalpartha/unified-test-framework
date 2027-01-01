import test from 'node:test';
import assert from 'node:assert/strict';
import { scanTextForSecrets } from '../../scripts/secret-scan.mjs';
import { resolveCloudGridConfig, resolveVideoMode } from '../../src/config/cloud-grid.ts';

test('secret scanner detects high-risk credential patterns while allowing env placeholders', () => {
  // Construct synthetic test patterns dynamically so this test file never stores literal token strings.
  const fakeAws = 'AKIA' + '1234567890ABCDEF';
  const fakeGh = 'ghp_' + 'a1b2c3d4e5f6g7h8i9j0k1l2';
  const fakePem = '-----BEGIN ' + 'PRIVATE KEY-----';
  const fakeAssign = 'LT_ACCESS_KEY=' + 'live_super_secret_999';

  assert.equal(scanTextForSecrets(fakeAws, 'sample.txt')[0]?.rule, 'aws-access-key');
  assert.equal(scanTextForSecrets(fakeGh, 'sample.txt')[0]?.rule, 'github-pat');
  assert.equal(scanTextForSecrets(fakePem, 'sample.txt')[0]?.rule, 'private-key');
  assert.equal(scanTextForSecrets(fakeAssign, 'sample.txt')[0]?.rule, 'hardcoded-secret-assignment');

  const safeTemplate = [
    'LT_ACCESS_KEY=${LT_ACCESS_KEY}',
    'LT_ACCESS_KEY=$LT_ACCESS_KEY',
    'API_TOKEN=',
    'WEB_PASSWORD=placeholder',
  ].join('\n');
  assert.deepEqual(scanTextForSecrets(safeTemplate, '.env.example'), []);
});

test('resolveVideoMode normalizes valid modes and defaults to off', () => {
  assert.equal(resolveVideoMode(undefined), 'off');
  assert.equal(resolveVideoMode('false'), 'off');
  assert.equal(resolveVideoMode('true'), 'on');
  assert.equal(resolveVideoMode('on'), 'on');
  assert.equal(resolveVideoMode('retain-on-failure'), 'retain-on-failure');
  assert.equal(resolveVideoMode('on-first-retry'), 'on-first-retry');
});

test('resolveCloudGridConfig stays offline by default and fails closed when enabled without credentials', () => {
  assert.equal(resolveCloudGridConfig({}), null);
  assert.equal(resolveCloudGridConfig({ USE_LAMBDATEST: 'false' }), null);

  assert.throws(() => resolveCloudGridConfig({ USE_LAMBDATEST: 'true' }), /LT_USERNAME/);
  assert.throws(() => resolveCloudGridConfig({ CLOUD_WS_ENDPOINT: 'https://bad.example' }), /ws:\/\//);

  const custom = resolveCloudGridConfig({ CLOUD_WS_ENDPOINT: 'wss://grid.example/cdp' });
  assert.deepEqual(custom, { provider: 'custom-cdp', wsEndpoint: 'wss://grid.example/cdp' });

  const lt = resolveCloudGridConfig(
    {
      USE_LAMBDATEST: 'true',
      LT_USERNAME: 'synthetic-user',
      LT_ACCESS_KEY: 'synthetic-key',
      BUILD_ID: 'ci-42',
      RECORD_VIDEO: 'retain-on-failure',
    },
    'pw-firefox',
  );
  assert.equal(lt?.provider, 'lambdatest');
  assert.ok(lt?.wsEndpoint.startsWith('wss://cdp.lambdatest.com/playwright?capabilities='));
  const decoded = JSON.parse(decodeURIComponent(lt.wsEndpoint.split('capabilities=')[1]));
  assert.equal(decoded.browserName, 'pw-firefox');
  assert.equal(decoded['LT:Options'].build, 'ci-42');
  assert.equal(decoded['LT:Options'].video, true);
});
