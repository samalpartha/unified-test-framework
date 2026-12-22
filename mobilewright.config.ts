import { defineConfig } from 'mobilewright';
import { env } from './src/config/env';

/**
 * Device settings used by the Mobilewright fixtures. Per-platform values are
 * overridden in playwright.mobile.config.ts projects.
 */
export default defineConfig({
  platform: 'android',
  bundleId: env.mobile.androidBundleId,
  timeout: 30_000,
  viewTree: 'on-failure',
});
