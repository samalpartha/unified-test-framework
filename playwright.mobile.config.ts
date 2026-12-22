import { defineConfig } from '@playwright/test';
import type { MobilewrightUseOptions } from 'mobilewright';
import { env } from './src/config/env';

/**
 * Mobile runner. Uses Playwright's runner with Mobilewright's fixtures (screen, device, expect).
 * Needs a booted simulator/emulator or a connected device; run `npx mobilewright doctor` first.
 */
export default defineConfig<MobilewrightUseOptions & { bundleId?: string; installApps?: string }>({
  testDir: './tests/mobile',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 120_000,
  forbidOnly: !!process.env.CI,
  reporter: [['list'], ['html', { open: 'never' }]],
  metadata: { environment: env.environment },
  projects: [
    {
      name: 'mobile-android',
      use: {
        platform: 'android',
        bundleId: env.mobile.androidBundleId,
        deviceId: env.mobile.deviceIdAndroid,
        installApps: env.mobile.androidApk,
      },
    },
    {
      name: 'mobile-ios',
      use: {
        platform: 'ios',
        bundleId: env.mobile.iosBundleId,
        deviceName: env.mobile.deviceNameIos ? new RegExp(env.mobile.deviceNameIos) : undefined,
        installApps: env.mobile.iosIpa,
      },
    },
  ],
});
