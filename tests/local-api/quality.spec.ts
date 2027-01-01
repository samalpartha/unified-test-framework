import {test,expect} from '../../src/fixtures/local';
import Ajv from 'ajv';
import {boundaryValues,equivalencePartitions,orthogonalL9,pairwise,transitionCases} from '../../src/design/techniques';
import {auditLinks,evaluateHeaderHygiene,inspectRedirectChain} from '../../src/api/http-hygiene';

const taskSchema={type:'object',required:['id','title','status'],additionalProperties:false,properties:{id:{type:'string',minLength:1},title:{type:'string',minLength:1,maxLength:80},status:{enum:['active','completed']}}};
const contract=new Ajv().compile(taskSchema);

test('health and JSON contract',{tag:['@bvt','@smoke','@contract']},async({request,headers})=>{
  const h=await request.get('/health');expect(h.status()).toBe(200);expect(await h.json()).toEqual({status:'ok'});
  const r=await request.post('/api/todos',{headers,data:{title:'contract'}});expect(r.status()).toBe(201);
  expect(contract(await r.json()),JSON.stringify(contract.errors)).toBeTruthy();
});
for(const n of boundaryValues(1,80))test('BVA title length '+n,{tag:['@regression','@boundary',...(n<1||n>80?['@negative']:[])]},async({request,headers})=>{
  const r=await request.post('/api/todos',{headers,data:{title:'x'.repeat(n)}});
  expect(r.status()).toBe(n>=1&&n<=80?201:400);
  const list=await request.get('/api/todos',{headers});expect(await list.json()).toHaveLength(n>=1&&n<=80?1:0);
});
const partitions=equivalencePartitions<unknown>([
  {name:'null',representative:null,valid:false},{name:'numeric',representative:10,valid:false},
  {name:'object',representative:{},valid:false},{name:'whitespace',representative:'  ',valid:false},
  {name:'unicode',representative:'नमस्ते 🌍',valid:true},{name:'surrounding whitespace',representative:'  book  ',valid:true}
]);
for(const p of partitions)test('EP '+p.name,{tag:['@regression','@partition',...(p.valid?[]:['@negative'])]},async({request,headers})=>{
  const r=await request.post('/api/todos',{headers,data:{title:p.representative}});expect(r.status()).toBe(p.valid?201:400);
  if(p.valid)expect((await r.json()).title).toBe((p.representative as string).trim());
});
for(const c of transitionCases)test('state '+c.from+' -> '+c.action,{tag:['@regression','@state']},async({request,headers})=>{
  const created=await request.post('/api/todos',{headers,data:{title:'state'}});expect(created.status()).toBe(201);
  const {id}=await created.json();if(c.from==='completed')expect((await request.patch('/api/todos/'+id,{headers,data:{action:'complete'}})).status()).toBe(200);
  const r=await request.patch('/api/todos/'+id,{headers,data:{action:c.action}});expect(r.status()).toBe(c.status);
  expect((await (await request.get('/api/todos',{headers})).json())[0].status).toBe(c.to);
});
const factorLevels=[['short','max','empty'],['plain','unicode','spaces'],['fresh','existing','completed'],['list','delete','complete']] as const;
for(const [i,row] of orthogonalL9<string>(factorLevels).entries())test('L9 combination '+(i+1)+' '+row.join('/'),{tag:['@regression','@orthogonal']},async({request,headers})=>{
  const [length,format,existing,action]=row;
  const char=format==='unicode'?'界':'a';
  const normalized=length==='empty'?'':length==='max'?char.repeat(80):char;
  const title=format==='spaces'?'  '+normalized+'  ':normalized;
  if(existing!=='fresh'){
    const seed=await request.post('/api/todos',{headers,data:{title:'seed'}});expect(seed.status()).toBe(201);
    if(existing==='completed')expect((await request.patch('/api/todos/'+(await seed.json()).id,{headers,data:{action:'complete'}})).status()).toBe(200);
  }
  const r=await request.post('/api/todos',{headers,data:{title}});expect(r.status()).toBe(length==='empty'?400:201);
  if(r.status()===201){const t=await r.json();if(action==='delete')expect((await request.delete('/api/todos/'+t.id,{headers})).status()).toBe(200);if(action==='complete')expect((await request.patch('/api/todos/'+t.id,{headers,data:{action:'complete'}})).status()).toBe(200);}
  const list=await request.get('/api/todos',{headers});expect(list.status()).toBe(200);
  expect(await list.json()).toHaveLength((existing==='fresh'?0:1)+(length==='empty'||action==='delete'?0:1));
});
// Decision table exercised over pairwise coverage of input, auth/session and request shape.
for(const [i,row] of pairwise<string>([['valid','empty','null'],['session','no-session'],['normal','extra']]).entries())test('pairwise decision '+(i+1)+' '+row.join('/'),{tag:['@regression','@pairwise','@decision']},async({request,headers})=>{
  const [value,session,shape]=row;const data:Record<string,unknown>={title:value==='valid'?'ok':value==='empty'?'':null};if(shape==='extra')data.admin=true;
  const response=await request.post('/api/todos',{headers:session==='session'?headers:{},data});
  expect(response.status()).toBe(value==='valid'&&session==='session'&&shape==='normal'?201:400);
});
test('security isolation, unauthorized admin, unknown IDs and malformed input',{tag:['@security','@regression','@negative']},async({request,headers})=>{
  const r=await request.post('/api/todos',{headers,data:{title:'private'}});expect(r.status()).toBe(201);const {id}=await r.json();
  const other={'X-Test-Session':'other-'+id};expect(await (await request.get('/api/todos',{headers:other})).json()).toEqual([]);
  expect((await request.patch('/api/todos/'+id,{headers:other,data:{action:'complete'}})).status()).toBe(404);
  expect((await request.delete('/api/todos/'+id,{headers:other})).status()).toBe(404);
  expect((await request.get('/api/admin')).status()).toBe(401);
  expect((await request.post('/api/todos',{headers:{...headers,'Content-Type':'application/json'},data:'{broken'})).status()).toBe(400);
  expect((await request.post('/api/todos',{headers:{...headers,'Content-Type':'text/plain'},data:'hello'})).status()).toBe(415);
  const securityHeaders=(await request.get('/api/todos',{headers})).headers();
  expect(securityHeaders['x-content-type-options']).toBe('nosniff');
  expect(securityHeaders['cache-control']).toBe('no-store');
  expect(securityHeaders['permissions-policy']).toContain('geolocation=()');
  expect(securityHeaders['cross-origin-resource-policy']).toBe('same-origin');
  expect(await (await request.get('/api/todos',{headers})).json()).toHaveLength(1);
});
test('concurrent creation does not lose data',{tag:['@regression','@concurrency']},async({request,headers})=>{
  const results=await Promise.all(Array.from({length:8},(_,i)=>request.post('/api/todos',{headers,data:{title:'concurrent '+i}})));
  expect(results.map(r=>r.status())).toEqual(Array(8).fill(201));
  const list=await (await request.get('/api/todos',{headers})).json();expect(list).toHaveLength(8);expect(new Set(list.map((t:{id:string})=>t.id)).size).toBe(8);
});
test('seeded API exploratory model and unknown resource checks',{tag:['@exploratory','@adhoc','@regression']},async({request,headers},info)=>{
  let state=Number(process.env.EXPLORATORY_SEED??7341)>>>0;const seed=state;
  const model=new Map<string,{title:string,status:string}>();const history:unknown[]=[];
  const rand=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state;};
  try{for(let i=0;i<20;i++){
    const ids=[...model.keys()];const op=ids.length===0?0:rand()%4;
    if(op===0){const title='API explore '+i;const r=await request.post('/api/todos',{headers,data:{title}});expect(r.status()).toBe(201);const t=await r.json();model.set(t.id,{title,status:'active'});history.push({op:'create',id:t.id,title});}
    else{const id=ids[rand()%ids.length];const expected=model.get(id)!;
      if(op===1){const action=expected.status==='active'?'complete':'reopen';const r=await request.patch('/api/todos/'+id,{headers,data:{action}});expect(r.status()).toBe(200);expected.status=action==='complete'?'completed':'active';history.push({op:action,id});}
      else if(op===2){expect((await request.delete('/api/todos/'+id,{headers})).status()).toBe(200);model.delete(id);history.push({op:'delete',id});}
      else{expect((await request.patch('/api/todos/'+id+'-missing',{headers,data:{action:'complete'}})).status()).toBe(404);history.push({op:'missing',id});}}
    const r=await request.get('/api/todos',{headers});expect(r.status()).toBe(200);expect(await r.json()).toEqual([...model].map(([id,item])=>({id,...item})));
  }}finally{await info.attach('exploratory-replay',{body:JSON.stringify({seed,history},null,2),contentType:'application/json'});}
});
test('shared API client rejects cross-origin credential leakage',{tag:['@security','@regression']},async({request,baseURL})=>{
  const {ApiClient}=await import('../../src/api/client');
  const client=new ApiClient(request,{baseURL:baseURL!,token:'synthetic-test-token'});
  expect((await client.get('/health')).status).toBe(200);
  await expect(client.get('https://example.invalid/')).rejects.toThrow('cross-origin');
  await expect(client.get('//example.invalid/')).rejects.toThrow('cross-origin');
});

test('experiment assignment is stable and both variants have equivalent API behavior',{tag:['@ab','@integration','@regression']},async({request})=>{
  const subjects=new Map<string,string>();
  for(let i=0;i<20&&subjects.size<2;i++){
    const session='experiment-'+i; const headers={'X-Test-Session':session};
    const response=await request.get('/api/experiment',{headers});expect(response.status()).toBe(200);
    const assignment=await response.json(); expect(assignment.experiment).toBe('task-cta-v1');
    expect(await (await request.get('/api/experiment',{headers})).json()).toEqual(assignment);
    subjects.set(assignment.variant,session);
  }
  expect([...subjects.keys()].sort()).toEqual(['A','B']);
  for(const session of subjects.values()){
    const headers={'X-Test-Session':session};
    const r=await request.post('/api/todos',{headers,data:{title:'variant task'}});expect(r.status()).toBe(201);
    const {id}=await r.json();expect((await request.patch('/api/todos/'+id,{headers,data:{action:'complete'}})).status()).toBe(200);
    expect(await (await request.get('/api/todos',{headers})).json()).toEqual([{id,title:'variant task',status:'completed'}]);
    expect((await request.delete('/api/todos/'+id,{headers})).status()).toBe(200);
    expect(await (await request.get('/api/todos',{headers})).json()).toEqual([]);
  }
});
test('rejects unsupported methods, routes and oversized requests',{tag:['@security','@negative','@contract','@regression']},async({request,headers})=>{
  expect((await request.get('/unknown')).status()).toBe(404);
  expect((await request.get('/api/todos/invalid/path',{headers})).status()).toBe(404);
  expect((await request.post('/api/experiment',{headers,data:{}})).status()).toBe(405);
  expect((await request.post('/api/todos',{headers,data:{title:'x'.repeat(9000)}})).status()).toBe(413);
  const created=await request.post('/api/todos',{headers,data:{title:'method'}});
  expect(created.status()).toBe(201);
  expect((await request.put('/api/todos/'+(await created.json()).id,{headers,data:{}})).status()).toBe(405);
});
test('HTTP header hygiene, redirect chain stability and core route link audit',{tag:['@security','@hygiene','@regression']},async({request,headers,baseURL},info)=>{
  const health=await request.get('/health');
  const hygiene=evaluateHeaderHygiene(health.headers(),{
    required:{'x-content-type-options':'nosniff','cache-control':'no-store'},
  });
  expect(hygiene.passed,JSON.stringify(hygiene)).toBe(true);

  const chain=await inspectRedirectChain(request,new URL('/',baseURL).href,{maxHops:3});
  expect(chain.loopDetected).toBe(false);
  expect(chain.exceededMaxHops).toBe(false);
  expect(chain.finalStatus).toBe(200);
  expect(chain.hops).toHaveLength(1);

  const routes=['/health','/','/app.js','/style.css','/api/todos','/health'].map(p=>new URL(p,baseURL).href);
  const linkAudit=await auditLinks(request,routes,{headers,concurrency:3});
  await info.attach('link-audit',{body:JSON.stringify(linkAudit,null,2),contentType:'application/json'});
  expect(linkAudit.total).toBe(5);
  expect(linkAudit.broken).toEqual([]);
  expect(linkAudit.rateLimited).toEqual([]);
});
