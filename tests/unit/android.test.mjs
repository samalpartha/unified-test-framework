import test from 'node:test';
import assert from 'node:assert/strict';
import {selectDevice,configuredAdbSerial,launcherComponent,isForeground,waitForeground,activate} from '../../src/mobile/android.ts';
const pkg='org.fdroid.basic', component=pkg+'/.MainActivity';
test('selects explicit online serial and rejects ambiguity',()=>{
  const list='List of devices attached\nemulator-5554 device\nemulator-5556 offline\n';
  assert.equal(selectDevice(list),'emulator-5554');
  assert.throws(()=>selectDevice(list,'missing'));
  assert.throws(()=>selectDevice(list+'phone device\n'));
});
test('resolves only the expected package',()=>{
  assert.equal(launcherComponent('priority=0\n'+component,pkg),component);
  assert.throws(()=>launcherComponent('other/.Activity',pkg));
});
test('does not mistake launcher focus for app foreground',()=>{
  assert.equal(isForeground('mCurrentFocus=Window{1 u0 launcher/.Home}','topResumedActivity='+component,pkg),false);
  assert.equal(isForeground('mCurrentFocus=Window{1 u0 '+component+'}','',pkg),true);
  assert.equal(isForeground('mCurrentFocus=null','topResumedActivity='+component,pkg),true);
});
test('waits for a genuine foreground and rejects if absent',async()=>{
  let checks=0;
  await waitForeground(args=>args.includes('windows')?++checks===1?'mCurrentFocus=launcher/.Home':'mCurrentFocus='+component:'',pkg,1000,1);
  await assert.rejects(waitForeground(()=> 'mCurrentFocus=launcher/.Home',pkg,5,1),/did not reach foreground/);
});
test('starts the resolved activity and rejects start errors',async()=>{
  const commands=[];
  const adb=args=>{commands.push(args);return args.includes('resolve-activity')?component:args.includes('start')?'Status: ok':args.includes('windows')?'mCurrentFocus='+component:''};
  await activate(adb,pkg);
  assert.deepEqual(commands[1],['shell','am','start','-W','-n',component]);
  await assert.rejects(activate(args=>args.includes('resolve-activity')?component:'Error: Activity not started',pkg),/start failed/);
});

test('separates Mobilewright AVD IDs from ADB transport serials',()=>{
  const list='List of devices attached\nemulator-5554 device\nemulator-5556 offline\nphone device\n';
  const env={ANDROID_DEVICE_ID:'test',ANDROID_ADB_SERIAL:'emulator-5554'};
  assert.equal(configuredAdbSerial(env),'emulator-5554');
  assert.equal(selectDevice(list,configuredAdbSerial(env)),'emulator-5554');
  assert.throws(()=>selectDevice(list,configuredAdbSerial({...env,ANDROID_ADB_SERIAL:'emulator-5556'})),/online device/);
  assert.equal(configuredAdbSerial({ANDROID_DEVICE_ID:'phone',ANDROID_ADB_SERIAL:''}),'phone');
  assert.equal(selectDevice(list,configuredAdbSerial({ANDROID_DEVICE_ID:'phone'})),'phone');
  assert.equal(configuredAdbSerial({ANDROID_DEVICE_ID:'',ANDROID_ADB_SERIAL:''}),undefined);
  assert.throws(()=>selectDevice(list,configuredAdbSerial({})),/online device/);
});
