import { test, expect } from '@mobilewright/test';
import { execFileSync } from 'node:child_process';
import { loadSpecs } from '../../src/sdd/spec';

const BUNDLE_ID = 'org.fdroid.basic';
const DEBUG = process.env.MOBILE_DEBUG === '1';

function adb(args: string[]): string {
  const adbPath = process.env.ADB_PATH ?? 'adb';
  const online = execFileSync(adbPath, ['devices'], { encoding: 'utf8' })
    .split('\n').map((l) => l.trim().split(/\s+/)).filter((p) => p[1] === 'device').map(p=>p[0]);
  const configured=process.env.ANDROID_DEVICE_ID;
  const serial=configured ? online.find(id=>id===configured) : online.length===1 ? online[0] : undefined;
  if (!serial) throw new Error('Select exactly one online device with ANDROID_DEVICE_ID');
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

// The launcher can show a "System UI isn't responding" dialog during a slow first start on CI. It
// covers the app, so dismiss it by its Wait button id (android:id/aerr_wait) before reading the tabs.
// The emulator's UI service can be killed mid-dump ("uiautomator dump" exit 137). That is a device
// fault, not an app failure, so retry only that error. Any other error, and real assertion failures,
// are thrown straight away.
async function readTreeWithRetry(screen: { viewTree(): Promise<any[]> }, attempts = 4): Promise<any[]> {
  for (let i = 1; ; i++) {
    try {
      return await screen.viewTree();
    } catch (err) {
      const isDumpFault = /uiautomator dump|failed to dump UI/i.test(String(err));
      if (!isDumpFault || i >= attempts) throw err;
      await new Promise((r) => setTimeout(r, 2000 * i));
    }
  }
}

// Captions vary by language, so the id is used, not the text.
async function dismissAnrIfShown(screen: { viewTree(): Promise<any[]>; tap(x: number, y: number): Promise<void> }) {
  const find = (nodes: any[]): any => {
    for (const n of nodes) {
      if (n.identifier === 'android:id/aerr_wait' || n.resourceId?.endsWith('aerr_wait')) return n;
      const hit = find(n.children ?? []);
      if (hit) return hit;
    }
    return undefined;
  };
  const wait = find(await readTreeWithRetry(screen));
  if (!wait) return false;
  const { x, y, width, height } = wait.bounds;
  await screen.tap(Math.round(x + width / 2), Math.round(y + height / 2));
  return true;
}

// Device-level check: no UI dump needed. It reads the foreground window and the process from adb,
// so it does not depend on the emulator's UI service, which is intermittently killed on CI.
test('starts the app and keeps it in the foreground', {tag:['@smoke','@bvt','@public']}, async ({ device }) => {
  await device.launchApp(BUNDLE_ID);
  let focused = false;
  for (let i = 0; i < 60 && !focused; i++) {
    focused = focus().includes(`${BUNDLE_ID}/`);
    if (!focused) execFileSync(process.platform === 'win32' ? 'ping' : 'sleep', process.platform === 'win32' ? ['-n', '2', '127.0.0.1'] : ['1'], { stdio: 'ignore' });
  }
  expect(focused, `foreground window: ${focus()}`).toBe(true);
  expect(adb(['shell', 'ps', '-A']).includes(BUNDLE_ID), 'app process is running').toBe(true);
});

// UI check: reads the screen text. This depends on the emulator's UI dump, so it can fail for
// reasons outside the app. Run it where the dump works.
test('shows the main tabs', {tag:['@regression','@public','@accessibility']}, async ({ device, screen }) => {
  await device.launchApp(BUNDLE_ID);
  // The app fetches its catalogue on start. Wait for that to finish before reading the tabs.
  await expect(screen.getByText('Fetching app repositories…')).not.toBeVisible({ timeout: 90_000 });
  await dismissAnrIfShown(screen);
  await expect(screen.getByText('F-Droid Basic')).toBeVisible();
  await expect(screen.getByText('Discover')).toBeVisible();
  await expect(screen.getByText('Search')).toBeVisible();
  await expect(screen.getByText('My apps')).toBeVisible();
});

// Executes the same validated specification model as the Web/API adapters.
for (const scenario of loadSpecs('mobile-android')) {
  test(scenario.id+' '+scenario.title, {tag:[...scenario.tags,'@public'],annotation:{type:'requirement',description:scenario.requirement}},async({device,screen},info)=>{
    await info.attach('specification',{body:JSON.stringify(scenario,null,2),contentType:'application/json'});
    for(const step of scenario.steps) await test.step(step.action,async()=>{
      if(step.action==='launch'){
        await device.launchApp(BUNDLE_ID);
        await expect(screen.getByText('Fetching app repositories…')).not.toBeVisible({timeout:90000});
        await dismissAnrIfShown(screen);
      }else if(step.action==='visible'){
        await expect(screen.getByText(step.text!)).toBeVisible();
      }else throw Error('Unsupported mobile action '+step.action);
    });
  });
}
test('navigation accessibility tree has named visible tabs', {tag:['@accessibility','@regression','@public']}, async({device,screen},info)=>{
  await device.launchApp(BUNDLE_ID);
  await expect(screen.getByText('Fetching app repositories…')).not.toBeVisible({timeout:90000});
  await dismissAnrIfShown(screen);
  const tree=await readTreeWithRetry(screen);
  const flatten=(nodes:any[]):any[]=>nodes.flatMap(n=>[n,...flatten(n.children??[])]);
  const visible=flatten(tree).filter(n=>n.isVisible!==false);
  for(const label of ['Discover','Search','My apps']) {
    expect(visible.some(n=>[n.label,n.text,n.value].includes(label)), 'Accessible name/text: '+label).toBe(true);
  }
  await info.attach('navigation-view-tree',{body:JSON.stringify(tree,null,2),contentType:'application/json'});
});
test('search navigation remains responsive and app stays foreground', {tag:['@regression','@exploratory','@public','@state']},async({device,screen})=>{
  await device.launchApp(BUNDLE_ID);
  await expect(screen.getByText('Fetching app repositories…')).not.toBeVisible({timeout:90000});
  await dismissAnrIfShown(screen);
  await screen.getByText('Search',{exact:true}).tap();
  expect(focus().includes(BUNDLE_ID)).toBe(true);
  await device.launchApp(BUNDLE_ID);
  expect(focus().includes(BUNDLE_ID)).toBe(true);
});
