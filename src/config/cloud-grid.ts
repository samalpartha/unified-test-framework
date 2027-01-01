export type VideoMode = 'off' | 'on' | 'retain-on-failure' | 'on-first-retry';

export interface CloudGridConnectOptions {
  readonly provider: 'lambdatest' | 'custom-cdp';
  readonly wsEndpoint: string;
}

/** Resolves opt-in Playwright video recording mode from env (default: off). */
export function resolveVideoMode(raw?: string): VideoMode {
  const value = (raw ?? 'off').trim().toLowerCase();
  if (value === 'true' || value === 'on') return 'on';
  if (value === 'retain-on-failure') return 'retain-on-failure';
  if (value === 'on-first-retry') return 'on-first-retry';
  return 'off';
}

/**
 * Resolves optional remote Playwright CDP grid connection options.
 * Returns `null` by default so local and CI runs remain 100% offline with zero secrets.
 * Fails closed if `USE_LAMBDATEST=true` is enabled without required credentials.
 */
export function resolveCloudGridConfig(
  source: Record<string, string | undefined> = process.env,
  browserName: 'Chrome' | 'pw-firefox' | 'pw-webkit' = 'Chrome',
): CloudGridConnectOptions | null {
  const customEndpoint = source.CLOUD_WS_ENDPOINT?.trim();
  if (customEndpoint) {
    if (!/^wss?:\/\//i.test(customEndpoint)) {
      throw new Error('CLOUD_WS_ENDPOINT must use ws:// or wss:// protocol');
    }
    return { provider: 'custom-cdp', wsEndpoint: customEndpoint };
  }

  if ((source.USE_LAMBDATEST ?? '').trim().toLowerCase() !== 'true') {
    return null;
  }

  const user = source.LT_USERNAME?.trim();
  const accessKey = source.LT_ACCESS_KEY?.trim();
  if (!user || !accessKey) {
    throw new Error('USE_LAMBDATEST=true requires LT_USERNAME and LT_ACCESS_KEY environment variables');
  }

  const capabilities = {
    browserName,
    browserVersion: source.LT_BROWSER_VERSION?.trim() || 'latest',
    'LT:Options': {
      platform: source.LT_PLATFORM?.trim() || 'Windows 11',
      build: source.BUILD_ID?.trim() || 'unified-test-framework-local',
      name: source.LT_TEST_NAME?.trim() || 'Unified Test Framework',
      user,
      accessKey,
      network: true,
      video: resolveVideoMode(source.RECORD_VIDEO) !== 'off',
      console: true,
    },
  };

  return {
    provider: 'lambdatest',
    wsEndpoint: `wss://cdp.lambdatest.com/playwright?capabilities=${encodeURIComponent(JSON.stringify(capabilities))}`,
  };
}
