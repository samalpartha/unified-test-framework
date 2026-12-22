import { config as loadDotenv } from 'dotenv';

loadDotenv();

function read(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (value === undefined || value === '') {
    throw new Error(`Missing required environment variable ${name}. Copy .env.example to .env and set it.`);
  }
  return value;
}

/** Single source of truth for every target the framework talks to. */
export const env = {
  /** Runs tests against: local | staging | production (free-form label, reported in test output). */
  environment: process.env.TEST_ENV ?? 'local',

  web: {
    baseURL: read('WEB_BASE_URL', 'https://demo.playwright.dev/todomvc'),
    username: process.env.WEB_USERNAME ?? '',
    password: process.env.WEB_PASSWORD ?? '',
  },

  api: {
    baseURL: read('API_BASE_URL', 'https://jsonplaceholder.typicode.com'),
    token: process.env.API_TOKEN ?? '',
  },

  mobile: {
    androidBundleId: process.env.ANDROID_BUNDLE_ID ?? 'com.example.myapp',
    iosBundleId: process.env.IOS_BUNDLE_ID ?? 'com.example.myapp',
    androidApk: process.env.ANDROID_APK_PATH,
    iosIpa: process.env.IOS_IPA_PATH,
    deviceNameIos: process.env.IOS_DEVICE_NAME,
    deviceIdAndroid: process.env.ANDROID_DEVICE_ID,
  },
} as const;

export type Env = typeof env;
