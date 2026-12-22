import { defineConfig, devices } from '@playwright/test';
import { env } from './src/config/env';

/**
 * Web + API runner. Mobile has its own config (playwright.mobile.config.ts) because it needs
 * a connected simulator, emulator or device and should not run on a plain CI box by default.
 */
export default defineConfig({
  testDir: './tests',
  testIgnore: ['**/mobile/**'],
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 4 : undefined,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  metadata: { environment: env.environment },
  projects: [
    {
      name: 'web',
      testDir: './tests/web',
      use: { ...devices['Desktop Chrome'], baseURL: env.web.baseURL },
    },
    {
      name: 'api',
      testDir: './tests/api',
      use: { baseURL: env.api.baseURL },
    },
  ],
});
