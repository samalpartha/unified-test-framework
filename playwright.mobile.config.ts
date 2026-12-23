import { defineConfig } from 'mobilewright';
import { env } from './src/config/env';

/**
 * Mobile runner. Uses Mobilewright's defineConfig, which starts the device coordinator the fixtures need.
 * Run with `npm run test:mobile:android`. Needs a booted emulator or a connected device; run
 * `npx mobilewright doctor` first.
 */
export default defineConfig({
  testDir: './tests/mobile',
  // Templates for your own app (tests/mobile-template) are not run here.
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 120_000,
  forbidOnly: !!process.env.CI,
  reporter: [['list'], ['html', { open: 'never' }]],
  projects: [
    {
      name: 'mobile-android',
      // One retry for emulator faults (the UI dump can be killed). The first attempt still shows in the report.
      retries: 1,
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
