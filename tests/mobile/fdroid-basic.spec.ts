import { test, expect } from '@mobilewright/test';
import { execFileSync } from 'node:child_process';

const BUNDLE_ID = 'org.fdroid.basic';
const DEBUG = process.env.MOBILE_DEBUG === '1';

function adb(args: string[]): string {
  const adbPath = process.env.ADB_PATH ?? 'adb';
  const serial = execFileSync(adbPath, ['devices'], { encoding: 'utf8' })
    .split('\n')
    .map((l) => l.trim().split(/\s+/))
    .find((p) => p[1] === 'device')?.[0];
  if (!serial) throw new Error('no adb device online');
  const out = execFileSync(adbPath, ['-s', serial, ...args], { encoding: 'utf8' });
  if (DEBUG) console.log(`[adb ${serial}] ${args.join(' ')} -> ${out.trim().slice(0, 200)}`);
  return out;
}

function grantState(): string {
  const line = adb(['shell', 'dumpsys', 'package', BUNDLE_ID])
    .split('\n')
    .find((l) => l.includes('POST_NOTIFICATIONS: granted'));
  return line?.trim() ?? 'POST_NOTIFICATIONS not listed';
}

function focus(): string {
  return adb(['shell', 'dumpsys', 'window']).split('\n').find((l) => l.includes('mCurrentFocus'))?.trim() ?? 'no focus line';
}

/**
 * Real public app: F-Droid Basic (org.fdroid.basic), installed from its signed APK on F-Droid.
 * Checks the launch screen and its three tabs. It does not need the app's catalogue to load.
 *
 * On first launch the app asks for notification permission, and Mobilewright's launchApp waits
 * for the app to reach the foreground, so that prompt blocks it. The test starts the app, grants
 * the permission while the prompt is up, then lets Mobilewright launch it.
 *
 * Set MOBILE_DEBUG=1 to log each adb step and the grant and focus state.
 */
// Skip the fixture launch: it would start the app before the permission can be granted.
test.use({ autoAppLaunch: false });

test.beforeAll(() => {
  if (DEBUG) console.log(`[debug] before start: ${grantState()} | ${focus()}`);
  adb(['shell', 'monkey', '-p', BUNDLE_ID, '-c', 'android.intent.category.LAUNCHER', '1']);
  let seen = false;
  for (let i = 0; i < 20 && !seen; i++) {
    seen = focus().includes('GrantPermissionsActivity');
    if (DEBUG) console.log(`[debug] poll ${i}: ${focus()}`);
    if (!seen) execFileSync(process.platform === 'win32' ? 'ping' : 'sleep', process.platform === 'win32' ? ['-n', '2', '127.0.0.1'] : ['1'], { stdio: 'ignore' });
  }
  if (DEBUG) console.log(`[debug] prompt seen: ${seen}`);
  adb(['shell', 'pm', 'grant', BUNDLE_ID, 'android.permission.POST_NOTIFICATIONS']);
  if (DEBUG) console.log(`[debug] after grant: ${grantState()} | ${focus()}`);
  adb(["shell", "am", "force-stop", BUNDLE_ID]);
});

test('launches and shows the main tabs', async ({ device, screen }) => {
  await device.launchApp(BUNDLE_ID);
  await expect(screen.getByText('F-Droid Basic')).toBeVisible();
  await expect(screen.getByText('Discover')).toBeVisible();
  await expect(screen.getByText('Search')).toBeVisible();
  await expect(screen.getByText('My apps')).toBeVisible();
});
