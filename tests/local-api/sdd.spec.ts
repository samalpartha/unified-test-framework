import {test,expect} from '../../src/fixtures/local';
import {loadSpecs} from '../../src/sdd/spec';
for(const scenario of loadSpecs('api')){
  test(scenario.id+' '+scenario.title,{tag:scenario.tags,annotation:{type:'requirement',description:scenario.requirement}},async({request,headers},info)=>{
    await info.attach('specification',{body:JSON.stringify(scenario,null,2),contentType:'application/json'});
    let id:string|undefined;
    for(const step of scenario.steps) await test.step(step.action,async()=>{
      switch(step.action){
        case 'create':{const r=await request.post('/api/todos',{headers,data:{title:step.title}});expect(r.status()).toBe(step.status);id=(await r.json()).id;break;}
        case 'transition':{expect(id).toBeTruthy();const r=await request.patch('/api/todos/'+id,{headers,data:{action:step.transition}});expect(r.status()).toBe(step.status);break;}
        case 'state':{const r=await request.get('/api/todos',{headers});expect(r.status()).toBe(200);expect((await r.json()).find((t:{id:string})=>t.id===id)?.status).toBe(step.text);break;}
        case 'delete':{const r=await request.delete('/api/todos/'+id,{headers});expect(r.status()).toBe(step.status);break;}
        case 'list':{const r=await request.get('/api/todos',{headers});expect(r.status()).toBe(200);expect(await r.json()).toHaveLength(step.count!);break;}
        default:throw Error('Unsupported action '+step.action);
      }
    });
  });
}
