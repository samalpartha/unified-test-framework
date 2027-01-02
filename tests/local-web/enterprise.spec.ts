import {test,expect} from '../../src/fixtures/local';
import {createHash} from 'node:crypto';
import {comparePngBuffers,createDiffPngBuffer} from '../../src/web/visual-diff';

test('visual stability and visible change sentinel',{tag:['@visual','@regression']},async({page,session},info)=>{
  await page.goto('/?session='+session);
  await expect(page.getByRole('textbox',{name:'Task title'})).toBeVisible();
  await page.evaluate(()=>document.fonts.ready);
  const options={animations:'disabled',caret:'hide'} as const;
  const digest=(buffer:Buffer)=>createHash('sha256').update(buffer).digest('hex');
  const first=await page.screenshot(options), repeat=await page.screenshot(options);
  expect(digest(first)).toBe(digest(repeat));
  const identicalDiff=comparePngBuffers(first,repeat,{maxDiffRatio:0});
  expect(identicalDiff.passed).toBe(true);
  expect(identicalDiff.mismatchedPixels).toBe(0);
  await page.getByRole('textbox',{name:'Task title'}).fill('Visual sentinel');
  await page.getByRole('button',{name:'Add task'}).click();
  await expect(page.getByTestId('task')).toContainText('Visual sentinel');
  const changed=await page.screenshot(options);
  expect(digest(changed)).not.toBe(digest(first));
  const {result:changedDiff,diffPng}=createDiffPngBuffer(first,changed,{maxDiffRatio:0});
  expect(changedDiff.passed).toBe(false);
  expect(changedDiff.mismatchedPixels).toBeGreaterThan(0);
  expect(diffPng).not.toBeNull();
  await info.attach('visual-diff-metrics',{body:JSON.stringify({identicalDiff,changedDiff},null,2),contentType:'application/json'});
  await info.attach('same-run-reference',{body:first,contentType:'image/png'});
  await info.attach('changed-render',{body:changed,contentType:'image/png'});
  await info.attach('visual-diff-highlight',{body:diffPng!,contentType:'image/png'});
});
test('localized browser input, currency, date and responsive width',{tag:['@localization','@compatibility','@regression']},async({browser,baseURL,session},info)=>{
  const context=await browser.newContext({locale:'fr-FR',timezoneId:'Europe/Paris',viewport:{width:375,height:812}});
  try{
    const page=await context.newPage();
    await page.goto(new URL('/?session='+session,baseURL).href);
    const title='Échéance – 東京';
    await page.getByRole('textbox',{name:'Task title'}).fill(title);
    await page.getByRole('button',{name:'Add task'}).click();
    await expect(page.getByTestId('task')).toContainText(title);
    const evidence=await page.evaluate(()=>({
      language:navigator.language,
      date:new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',day:'2-digit',month:'2-digit',year:'numeric'}).format(new Date('2025-01-01T23:30:00Z')),
      currency:new Intl.NumberFormat('fr-FR',{style:'currency',currency:'EUR'}).format(1234.56),
      width:document.documentElement.scrollWidth,viewport:innerWidth
    }));
    expect(evidence.language).toBe('fr-FR');expect(evidence.date).toBe('02/01/2025');
    expect(evidence.currency).toMatch(/1\s234,56\s€/);expect(evidence.width).toBeLessThanOrEqual(evidence.viewport);
    await info.attach('locale-evidence',{body:JSON.stringify(evidence),contentType:'application/json'});
  }finally{await context.close();}
});
