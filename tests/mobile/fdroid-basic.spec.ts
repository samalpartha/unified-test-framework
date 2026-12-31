import { test, expect } from '@mobilewright/test';
import { activate, configuredAdbSerial, createAdb, waitForeground } from '../../src/mobile/android';
import { performance } from 'node:perf_hooks';
import { loadSpecs } from '../../src/sdd/spec';

const BUNDLE_ID = 'org.fdroid.basic';
const adb = (args:string[]) => createAdb()(args);
const focus = () => adb(['shell','dumpsys','window','windows']).split('\n').find(l=>l.includes('mCurrentFocus'))?.trim() ?? 'no focus line';
const launch = () => activate(adb, BUNDLE_ID);

// Mobilewright supplies the device/session and UI actions. ADB explicitly starts the resolved
// launcher activity, since launchApp can return while the Android launcher still has focus.
test.use({ autoAppLaunch: false });
test.beforeAll(() => {
  adb(['shell','pm','grant',BUNDLE_ID,'android.permission.POST_NOTIFICATIONS']);
  if (process.env.CI && configuredAdbSerial()?.startsWith('emulator-')) {
    adb(['shell','input','keyevent','KEYCODE_WAKEUP']);
    adb(['shell','wm','dismiss-keyguard']);
  }
});

// UIAutomator can be killed by a resource-starved emulator. Capture one coherent snapshot
// per attempt, retry bounded infrastructure faults only, and never mark missing tabs as passing.
type UiNode = {identifier?:string;resourceId?:string;label?:string;text?:string;value?:string;isVisible?:boolean;bounds:{x:number;y:number;width:number;height:number};children?:UiNode[]};
const flatten=(nodes:UiNode[]):UiNode[]=>nodes.flatMap(n=>[n,...flatten(n.children??[])]);
const named=(nodes:UiNode[],label:string)=>nodes.some(n=>n.isVisible!==false&&[n.label,n.text,n.value].includes(label));
const mainLabels=['Discover','Search','My apps'];
async function navigationTree(screen:{viewTree():Promise<UiNode[]>;tap(x:number,y:number):Promise<void>}, labels=mainLabels):Promise<UiNode[]>{
  const deadline=performance.now()+90000;let last='no snapshot';let attempts=0;
  while(performance.now()<deadline && attempts++<6){
    let tree:UiNode[];
    try{tree=flatten(await screen.viewTree());}
    catch(error){
      if(!/uiautomator dump|failed to dump UI/i.test(String(error)))throw error;
      last=String(error);console.warn('Mobile UI infrastructure attempt '+attempts+': '+last.slice(0,500));
      await new Promise(r=>setTimeout(r,Math.min(2000*attempts,5000)));continue;
    }
    const wait=tree.find(n=>n.identifier==='android:id/aerr_wait'||n.resourceId?.endsWith('aerr_wait'));
    if(wait){const {x,y,width,height}=wait.bounds;await screen.tap(Math.round(x+width/2),Math.round(y+height/2));last='ANR Wait dismissed';}
    else if(labels.every(label=>named(tree,label)))return tree;
    else last='missing labels: '+labels.filter(label=>!named(tree,label)).join(', ');
    await new Promise(r=>setTimeout(r,1500));
  }
  throw Error('Navigation not verified after '+attempts+' snapshots: '+last+'; '+focus());
}

test.afterEach(async({},info)=>{
  if(info.status===info.expectedStatus)return;
  try{await info.attach('android-device-focus',{body:focus(),contentType:'text/plain'});}catch(error){console.warn('Unable to capture focus: '+String(error));}
  try{await info.attach('android-activities',{body:adb(['shell','dumpsys','activity','activities']),contentType:'text/plain'});}catch(error){console.warn('Unable to capture activities: '+String(error));}
  try{await info.attach('android-recent-logcat',{body:adb(['shell','logcat','-d','-t','250']),contentType:'text/plain'});}catch(error){console.warn('Unable to capture logcat: '+String(error));}
});
// Device-level check: no UI dump needed. It reads the foreground window and the process from adb,
// so it does not depend on the emulator's UI service, which is intermittently killed on CI.
test('starts the app and keeps it in the foreground', {tag:['@smoke','@bvt','@public']}, async ({ device }) => {
  expect(device).toBeDefined();
  await launch();
  expect(adb(['shell','pidof',BUNDLE_ID]).trim()).toMatch(/^\d+(?:\s+\d+)*$/);
});

// UI check: reads the screen text. This depends on the emulator's UI dump, so it can fail for
// reasons outside the app. Run it where the dump works.
test('shows the main tabs', {tag:['@regression','@public','@accessibility']}, async ({ device, screen }) => {
  await launch();
  const labels=['F-Droid Basic',...mainLabels];
  const tree=await navigationTree(screen,labels);
  for(const label of labels)expect(named(tree,label),label).toBe(true);
});

// Executes the same validated specification model as the Web/API adapters.
for (const scenario of loadSpecs('mobile-android')) {
  test(scenario.id+' '+scenario.title, {tag:[...scenario.tags,'@public'],annotation:{type:'requirement',description:scenario.requirement}},async({device,screen},info)=>{
    await info.attach('specification',{body:JSON.stringify(scenario,null,2),contentType:'application/json'});
    let tree:UiNode[]=[];
    for(const step of scenario.steps) await test.step(step.action,async()=>{
      if(step.action==='launch'){
        await launch();
        tree=await navigationTree(screen);
      }else if(step.action==='visible'){
        expect(named(tree,step.text!),step.text!).toBe(true);
      }else throw Error('Unsupported mobile action '+step.action);
    });
  });
}
test('navigation accessibility tree has named visible tabs', {tag:['@accessibility','@regression','@public']}, async({device,screen},info)=>{
  await launch();
  const tree=await navigationTree(screen);
  const visible=tree.filter(n=>n.isVisible!==false);
  for(const label of ['Discover','Search','My apps']) {
    expect(visible.some(n=>[n.label,n.text,n.value].includes(label)), 'Accessible name/text: '+label).toBe(true);
  }
  await info.attach('navigation-view-tree',{body:JSON.stringify(tree,null,2),contentType:'application/json'});
});
test('search navigation remains responsive and app stays foreground', {tag:['@regression','@exploratory','@public','@state']},async({device,screen})=>{
  await launch();
  await navigationTree(screen);
  await screen.getByText('Search',{exact:true}).tap();
  await navigationTree(screen);
  await waitForeground(adb,BUNDLE_ID);
  await launch();
  await waitForeground(adb,BUNDLE_ID);
});
