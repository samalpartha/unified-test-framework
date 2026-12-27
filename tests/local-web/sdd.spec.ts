import {test,expect} from '../../src/fixtures/local';
import {loadSpecs} from '../../src/sdd/spec';
for(const scenario of loadSpecs('web')){
  test(scenario.id+' '+scenario.title,{tag:scenario.tags,annotation:{type:'requirement',description:scenario.requirement}},async({page,session},info)=>{
    await info.attach('specification',{body:JSON.stringify(scenario,null,2),contentType:'application/json'});
    for(const step of scenario.steps) await test.step(step.action,async()=>{
      switch(step.action){
        case 'open':await page.goto('/?session='+session);break;
        case 'add':await page.getByRole('textbox',{name:'Task title'}).fill(step.title!);await page.getByRole('button',{name:'Add task'}).click();break;
        case 'complete':case 'reopen':case 'delete':await page.getByRole('button',{name:step.action[0].toUpperCase()+step.action.slice(1)+' '+step.title,exact:true}).click();break;
        case 'visible':if(step.text!.includes(' (')) await expect(page.getByTestId('task')).toContainText(step.text!);else await expect(page.getByText(step.text!,{exact:true})).toBeVisible();break;
        case 'count':await expect(page.getByTestId('task')).toHaveCount(step.count!);break;
        default:throw Error('Unsupported action '+step.action);
      }
    });
  });
}
