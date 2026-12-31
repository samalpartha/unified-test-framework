import { execFileSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

export function selectDevice(output: string, configured?: string): string {
  const online = output.split('\n').map(l => l.trim().split(/\s+/)).filter(p => p[1] === 'device').map(p => p[0]);
  const serial = configured ? online.find(id => id === configured) : online.length === 1 ? online[0] : undefined;
  if (!serial) throw Error('Select exactly one online device with ANDROID_ADB_SERIAL (or legacy ANDROID_DEVICE_ID)');
  return serial;
}
export function launcherComponent(output: string, pkg: string): string {
  const match = output.split('\n').map(s => s.trim()).find(s => s.startsWith(pkg + '/') && /^[\w.]+\/[\w.$]+$/.test(s));
  if (!match) throw Error('No launcher activity resolved for ' + pkg + ': ' + output);
  return match;
}
export function isForeground(window: string, activities: string, pkg: string): boolean {
  const focused = window.split('\n').find(l => l.includes('mCurrentFocus='));
  // A known, conflicting focused window must not count as foreground.
  if (focused && !/mCurrentFocus=null/.test(focused)) return focused.includes(pkg + '/');
  return activities.split('\n').some(l => /(?:topResumedActivity|mResumedActivity|ResumedActivity)[:=]/.test(l) && l.includes(pkg + '/'));
}
export type Adb = (args: string[]) => string;
// Mobilewright identifies an emulator by its AVD name, while adb uses a transport serial.
export function configuredAdbSerial(env: NodeJS.ProcessEnv = process.env): string | undefined {
  return env.ANDROID_ADB_SERIAL || env.ANDROID_DEVICE_ID || undefined;
}
export function createAdb(): Adb {
  const executable = process.env.ADB_PATH || 'adb';
  const serial = selectDevice(execFileSync(executable, ['devices'], { encoding: 'utf8', timeout: 15000 }), configuredAdbSerial());
  return args => execFileSync(executable, ['-s', serial, ...args], { encoding: 'utf8', timeout: 20000 });
}
export async function waitForeground(adb: Adb, pkg: string, timeout = 25000, poll = 500): Promise<void> {
  const end = Date.now() + timeout;
  let window = '', activities = '';
  do {
    window = adb(['shell','dumpsys','window','windows']);
    activities = adb(['shell','dumpsys','activity','activities']);
    if (isForeground(window, activities, pkg)) return;
    if (Date.now() < end) await delay(poll);
  } while (Date.now() < end);
  throw Error('App did not reach foreground: ' + pkg + '; ' + window.split('\n').find(l=>l.includes('mCurrentFocus')) + '; ' + activities.split('\n').filter(l=>l.includes('ResumedActivity')).join(' '));
}
export async function activate(adb: Adb, pkg: string): Promise<void> {
  const component = launcherComponent(adb(['shell','cmd','package','resolve-activity','--brief','-a','android.intent.action.MAIN','-c','android.intent.category.LAUNCHER',pkg]), pkg);
  const result = adb(['shell','am','start','-W','-n',component]);
  if (/Error(?:\s|:)|Status:\s*(?:timeout|error)/i.test(result)) throw Error('Android start failed: ' + result);
  await waitForeground(adb, pkg);
}
