import {test,expect} from '../../src/fixtures/local';
import AxeBuilder from '@axe-core/playwright';
import {evaluateHeaderHygiene} from '../../src/api/http-hygiene';
import {RESPONSIVE_VIEWPORTS} from '../../src/config/viewports';

test('keyboard workflow and WCAG 2 A/AA automated scan',{tag:['@accessibility','@bvt','@regression']},async({page,session},info)=>{
  await page.goto('/?session='+session);
  const input=page.getByRole('textbox',{name:'Task title'});await input.focus();await expect(input).toBeFocused();
  await page.keyboard.type('Keyboard task');await page.keyboard.press('Tab');await expect(page.getByRole('button',{name:'Add task'})).toBeFocused();
  await page.keyboard.press('Enter');await expect(page.getByTestId('task')).toContainText('Keyboard task');
  const scan=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();
  await info.attach('axe-results',{body:JSON.stringify(scan,null,2),contentType:'application/json'});
  expect(scan.violations.map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.map(n=>n.target)}))).toEqual([]);
});
test('axe focus-rule sentinel: known hidden focusable contenteditable and positive control',{tag:['@accessibility','@oracle','@regression']},async({page},info)=>{
  // Independent fixture inspired by axe-core #5653. Not a claim that the pending fix has shipped.
  await page.setContent('<html lang="en"><head><title>Focus sentinel</title></head><body><main><div aria-hidden="true"><button>Hidden focus</button></div><label for="editor">Editor</label><div id="editor" contenteditable="true" role="textbox" aria-label="Editor">Editable</div></main></body></html>');
  const scan=await new AxeBuilder({page}).withRules(['aria-hidden-focus']).analyze();
  await info.attach('focus-rule-sentinel',{body:JSON.stringify(scan,null,2),contentType:'application/json'});
  expect(scan.violations.some(v=>v.id==='aria-hidden-focus')).toBe(true);
  expect(scan.violations.flatMap(v=>v.nodes).some(n=>n.target.includes('#editor'))).toBe(false);
  // Verify browser focus directly. Automated accessibility checks are not complete WCAG conformance.
  await page.locator('#editor').focus();await expect(page.locator('#editor')).toBeFocused();
});
test('contenteditable inherited focus and false boundary',{tag:['@accessibility','@oracle','@regression']},async({page})=>{
  await page.setContent('<main><div contenteditable="true" id="host" aria-label="Editor"><span id="child">Text</span><span id="disabled" contenteditable="false">Locked</span></div></main>');
  await page.locator('#host').focus();await expect(page.locator('#host')).toBeFocused();
  await expect(page.locator('#child')).toHaveJSProperty('isContentEditable',true);
  await expect(page.locator('#disabled')).toHaveJSProperty('isContentEditable',false);
});
test('API-to-UI state and reload persistence',{tag:['@integration','@regression','@bvt']},async({page,request,session,headers})=>{
  const r=await request.post('/api/todos',{headers,data:{title:'API seeded task'}});expect(r.status()).toBe(201);
  await page.goto('/?session='+session);await expect(page.getByTestId('task')).toContainText('API seeded task');
  await page.getByRole('button',{name:'Complete API seeded task'}).click();await expect(page.getByTestId('task')).toContainText('completed');
  const list=await request.get('/api/todos',{headers});expect((await list.json())[0].status).toBe('completed');
  await page.reload();await expect(page.getByTestId('task')).toContainText('completed');
});
test('literal text rendering and response headers',{tag:['@security','@regression']},async({page,session})=>{
  const r=await page.goto('/?session='+session);
  const hygiene=evaluateHeaderHygiene(r?.headers()??{},{
    required:{
      'content-security-policy':"script-src 'self'",
      'x-frame-options':'DENY',
      'permissions-policy':'camera=()',
      'cross-origin-embedder-policy':'require-corp',
      'cross-origin-opener-policy':'same-origin',
      'cross-origin-resource-policy':'same-origin',
    },
  });
  expect(hygiene.passed,JSON.stringify(hygiene)).toBe(true);
  const payload='<img src=x onerror=alert(1)>';
  await page.getByRole('textbox',{name:'Task title'}).fill(payload);
  await page.getByRole('button',{name:'Add task'}).click();
  await expect(page.getByTestId('task')).toContainText(payload);
  await expect(page.getByTestId('task').locator('img')).toHaveCount(0);
});
test('responsive layout and validation',{tag:['@regression','@responsive','@negative']},async({page,session})=>{
  await page.setViewportSize({width:360,height:740});await page.goto('/?session='+session);
  await page.getByRole('button',{name:'Add task'}).click();await expect(page.getByRole('status')).toContainText('Title must contain');
  await expect(page.getByTestId('task')).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});
test('seeded exploratory sequence preserves model',{tag:['@exploratory','@adhoc','@regression']},async({page,session},info)=>{
  const seed=Number(process.env.EXPLORATORY_SEED??7341)>>>0;let state=seed;
  const choices:string[]=[];const model=new Map<string,string>();await page.goto('/?session='+session);
  const rand=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state;};
  try{for(let i=0;i<12;i++){
    const keys=[...model.keys()];const action=keys.length===0?0:rand()%3;
    if(action===0){const title='Explore '+i;choices.push('add '+title);await page.getByRole('textbox',{name:'Task title'}).fill(title);await page.getByRole('button',{name:'Add task'}).click();model.set(title,'active');}
    else{const title=keys[rand()%keys.length];if(action===1){const next=model.get(title)==='active'?'completed':'active';const op=next==='completed'?'Complete':'Reopen';choices.push(op+' '+title);await page.getByRole('button',{name:op+' '+title}).click();model.set(title,next);}else{choices.push('Delete '+title);await page.getByRole('button',{name:'Delete '+title}).click();model.delete(title);}}
    await expect(page.getByTestId('task')).toHaveCount(model.size);
    for(const [title,status] of model)await expect(page.getByTestId('task').filter({hasText:title+' ('})).toContainText('('+status+')');
  }}finally{await info.attach('exploratory-replay',{body:JSON.stringify({seed,choices},null,2),contentType:'application/json'});}
});
for(const [length,valid] of [[0,false],[1,true],[80,true],[81,false]] as const){
  test('UI title boundary '+length,{tag:['@boundary','@regression']},async({page,session})=>{
    await page.goto('/?session='+session);await page.getByRole('textbox',{name:'Task title'}).fill('x'.repeat(length));
    await page.getByRole('button',{name:'Add task'}).click();await expect(page.getByRole('status')).toContainText(valid?'Task added':'Title must contain');
    await expect(page.getByTestId('task')).toHaveCount(valid?1:0);
  });
}
test('recover from a simulated API transport failure',{tag:['@resilience','@negative','@regression']},async({page,session})=>{
  await page.goto('/?session='+session);
  await page.route('**/api/todos',async route=>{if(route.request().method()==='POST')await route.abort('failed');else await route.continue();});
  await page.getByRole('textbox',{name:'Task title'}).fill('Retry task');await page.getByRole('button',{name:'Add task'}).click();
  await expect(page.getByRole('status')).toContainText(/failed|fetch|network/i);
  await expect(page.getByTestId('task')).toHaveCount(0);
  await page.unroute('**/api/todos');await page.getByRole('button',{name:'Add task'}).click();
  await expect(page.getByTestId('task')).toContainText('Retry task');await expect(page.getByTestId('task')).toHaveCount(1);
});
test('contenteditable accessibility regression diagnostic from axe-core focus issue',{tag:['@accessibility','@oracle','@regression']},async({page},info)=>{
  await page.setContent('<html lang="en"><head><title>Contenteditable focus fixture</title></head><body><main><div aria-hidden="true" id="hidden"><div contenteditable="true" id="hiddenEditor">Hidden editable</div></div><section id="region" style="height:50px;width:180px;overflow:auto"><div contenteditable="true" id="regionEditor" aria-label="Scroll editor" role="textbox" style="height:200px">Scrollable content</div></section></main></body></html>');
  const report=await new AxeBuilder({page}).withRules(['aria-hidden-focus','scrollable-region-focusable']).analyze();
  await info.attach('axe-contenteditable-diagnostic',{body:JSON.stringify({reference:'https://github.com/dequelabs/axe-core/pull/5653',report},null,2),contentType:'application/json'});
  // The upstream PR is pending: axe output is diagnostic, not used as a false conformance assertion.
  // The browser supplies an independent focusability oracle for both contenteditable hosts.
  await page.locator('#hiddenEditor').focus();await expect(page.locator('#hiddenEditor')).toBeFocused();
  await page.locator('#regionEditor').focus();await expect(page.locator('#regionEditor')).toBeFocused();
  expect(await page.locator('#region').evaluate(e=>e.scrollHeight>e.clientHeight)).toBe(true);
});

for(const variant of ['A','B'])test('experiment variant '+variant+' meets task acceptance criteria',{tag:['@ab','@uat','@integration','@regression']},async({page,request,session:uniqueSession})=>{
  let session='';
  for(let i=0;i<50;i++){
    const candidate=uniqueSession+'-'+i;
    const r=await request.get('/api/experiment',{headers:{'X-Test-Session':candidate}});
    expect(r.status()).toBe(200);
    if((await r.json()).variant===variant){session=candidate;break;}
  }
  expect(session).not.toBe('');
  await page.goto('/?session='+session+'&experiment=1');
  await expect(page.locator('body')).toHaveAttribute('data-variant',variant);
  await page.getByRole('textbox',{name:'Task title'}).fill('Accepted task');
  await page.getByRole('button',{name:variant==='A'?'Add task':'Create task'}).click();
  await expect(page.getByTestId('task')).toContainText('Accepted task');
  await page.reload();await expect(page.locator('body')).toHaveAttribute('data-variant',variant);
  await page.getByRole('button',{name:'Complete Accepted task'}).click();
  await expect(page.getByTestId('task')).toContainText('completed');
  await page.getByRole('button',{name:'Delete Accepted task'}).click();
  await expect(page.getByTestId('task')).toHaveCount(0);
});
test('recover when completion and deletion requests fail',{tag:['@resilience','@regression','@integration']},async({page,session})=>{
  await page.goto('/?session='+session);
  await page.getByRole('textbox',{name:'Task title'}).fill('Recover mutation');
  await page.getByRole('button',{name:'Add task'}).click();
  await expect(page.getByTestId('task')).toContainText('active');
  await page.route('**/api/todos/*',r=>r.abort('failed'));
  await page.getByRole('button',{name:'Complete Recover mutation'}).click();
  await expect(page.getByRole('status')).toContainText(/failed|fetch|network/i);
  await expect(page.getByTestId('task')).toContainText('active');
  await page.getByRole('button',{name:'Delete Recover mutation'}).click();
  await expect(page.getByTestId('task')).toHaveCount(1);
  await page.unroute('**/api/todos/*');
  await page.getByRole('button',{name:'Delete Recover mutation'}).click();
  await expect(page.getByTestId('task')).toHaveCount(0);
});

for(const vp of RESPONSIVE_VIEWPORTS){
  test(`cross-device breakpoint ${vp.name} (${vp.width}x${vp.height}) renders without horizontal overflow`,{tag:['@cross_device','@responsive','@regression']},async({page,session})=>{
    await page.setViewportSize({width:vp.width,height:vp.height});
    await page.goto('/?session='+session);
    await expect(page.getByRole('textbox',{name:'Task title'})).toBeVisible();
    await expect(page.getByRole('button',{name:'Add task'})).toBeVisible();
    const scrollWidth=await page.evaluate(()=>document.documentElement.scrollWidth);
    expect(scrollWidth).toBeLessThanOrEqual(vp.width);
  });
}
